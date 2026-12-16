import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { sign, SIGNATURE_HEADER } from "./lib/signing";

/** Convex -> n8n: deliver the signed webhook, with retries. */

const RETRY_DELAYS_MS = [15_000, 60_000, 5 * 60_000, 10 * 60_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
/** Longer than any retry delay and than the claim lease, so only lost work is swept. */
const STALE_AFTER_MS = 15 * 60_000;

/** Schedules another dispatch, or marks the event failed once attempts run out. */
export async function retryOrFail(
  ctx: MutationCtx,
  event: Doc<"automationEvents">,
  error: string,
  retryable = true,
): Promise<void> {
  const delay = RETRY_DELAYS_MS[event.attempts - 1];
  const willRetry = retryable && delay !== undefined;
  await ctx.db.patch(event._id, {
    status: willRetry ? "queued" : "failed",
    updatedAt: Date.now(),
    lastError: error,
    claimant: undefined,
    claimExpiresAt: undefined,
  });
  if (willRetry) {
    await ctx.scheduler.runAfter(delay, internal.automationDispatch.dispatch, {
      eventId: event._id,
    });
  }
}

export const dispatch = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.runMutation(internal.automationDispatch.begin, { eventId });
    if (!event) return;

    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automationDispatch.finish, {
        eventId,
        error: "n8n_not_configured",
        retryable: false,
      });
      return;
    }

    // A thin event: no names, emails or tool details. n8n gets those only after
    // it has verified this signature and claimed the event over a signed call.
    const body = JSON.stringify({
      eventId,
      type: event.type,
      timestamp: Math.floor(Date.now() / 1000),
    });

    let error: string | undefined;
    let retryable = true;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [SIGNATURE_HEADER]: await sign(secret, body),
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        error = `webhook_http_${response.status}`;
        // 401 means the secrets differ, and repeating the call can't fix that.
        // A 404 can be a workflow that isn't active yet, so that one is retried.
        retryable = response.status !== 401;
      }
    } catch {
      error = "webhook_unreachable";
    }
    await ctx.runMutation(internal.automationDispatch.finish, { eventId, error, retryable });
  },
});

export const begin = internalMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (!event || event.status !== "queued") return null;
    await ctx.db.patch(eventId, { attempts: event.attempts + 1, updatedAt: Date.now() });
    return { type: event.type };
  },
});

export const finish = internalMutation({
  args: {
    eventId: v.id("automationEvents"),
    error: v.optional(v.string()),
    retryable: v.boolean(),
  },
  handler: async (ctx, { eventId, error, retryable }) => {
    const event = await ctx.db.get(eventId);
    // n8n may already have claimed or even delivered the event. Never step backwards.
    if (!event || event.status !== "queued") return;
    if (error) {
      console.error("Automation dispatch failed", { eventId, error, attempt: event.attempts });
      await retryOrFail(ctx, event, error, retryable);
    } else {
      await ctx.db.patch(eventId, { status: "dispatched", updatedAt: Date.now() });
    }
  },
});

/**
 * Catches events that n8n accepted but never finished (a crash, or a lost
 * callback), so nothing stays "in progress" for good. Runs from crons.ts.
 */
export const sweepStale = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - STALE_AFTER_MS;
    for (const status of ["queued", "dispatched", "sending"] as const) {
      const stale = await ctx.db
        .query("automationEvents")
        .withIndex("by_status_updatedAt", (q) => q.eq("status", status).lt("updatedAt", cutoff))
        .take(100);
      for (const event of stale) {
        // Reminders are driven by the n8n schedule, so there is no webhook to resend.
        const retryable = event.type !== "reminder.overdue";
        await retryOrFail(ctx, event, `stalled_while_${status}`, retryable);
      }
    }
  },
});
