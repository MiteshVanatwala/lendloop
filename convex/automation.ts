import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { retryOrFail } from "./automationDispatch";
import { addDays, daysBetween, isIsoDate, utcToday } from "./lib/dates";

/**
 * n8n -> Convex. These are internal functions, reachable only through the signed
 * endpoints in http.ts. Ids arrive as untrusted strings and are normalized here.
 */

/** How long one n8n execution may hold an event before another can take over. */
const CLAIM_LEASE_MS = 10 * 60_000;
const OVERDUE_BATCH = 100;

const reminderKey = (loanId: string, date: string) => `reminder:${loanId}:${date}`;

function isSettled(event: Doc<"automationEvents">, now: number): boolean {
  return (
    event.status === "delivered" ||
    (event.status === "sending" && (event.claimExpiresAt ?? 0) > now)
  );
}

/** Overdue loans that still need today's reminder. Ids only, no personal data. */
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = utcToday();
    const loans: { loanId: string; reminderDate: string }[] = [];
    const overdue = ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today));
    for await (const loan of overdue) {
      const event = await ctx.db
        .query("automationEvents")
        .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", reminderKey(loan._id, today)))
        .unique();
      if (event && isSettled(event, Date.now())) continue;
      if (loans.length === OVERDUE_BATCH) return { loans, hasMore: true };
      loans.push({ loanId: loan._id, reminderDate: today });
    }
    return { loans, hasMore: false };
  },
});

/**
 * Grants one execution the right to send, and only then releases the recipient.
 * The same claimant may ask again, so an HTTP retry after a lost response works.
 */
async function grantClaim(
  ctx: MutationCtx,
  event: Doc<"automationEvents">,
  loan: Doc<"loans">,
  claimant: string,
) {
  const now = Date.now();
  const heldByCaller = event.status === "sending" && event.claimant === claimant;
  if (isSettled(event, now) && !heldByCaller) {
    return { claimed: false as const, reason: "already_handled" };
  }
  const recipient = await ctx.db.get(event.recipientId);
  if (!recipient) return { claimed: false as const, reason: "recipient_missing" };

  await ctx.db.patch(event._id, {
    status: "sending",
    claimant,
    claimExpiresAt: now + CLAIM_LEASE_MS,
    updatedAt: now,
  });
  return {
    claimed: true as const,
    notification: {
      eventId: event._id,
      type: event.type,
      recipient: { name: recipient.name, email: recipient.email },
      toolName: loan.toolName,
      startDate: loan.startDate,
      endDate: loan.endDate,
      ...(event.type === "reminder.overdue" && {
        daysOverdue: daysBetween(loan.endDate, utcToday()),
      }),
    },
  };
}

export const claimEvent = internalMutation({
  args: { eventId: v.string(), claimant: v.string() },
  handler: async (ctx, { eventId, claimant }) => {
    const id = ctx.db.normalizeId("automationEvents", eventId);
    const event = id && (await ctx.db.get(id));
    const loan = event && (await ctx.db.get(event.loanId));
    if (!event || !loan) return null;
    return await grantClaim(ctx, event, loan, claimant);
  },
});

export const claimReminder = internalMutation({
  args: { loanId: v.string(), reminderDate: v.string(), claimant: v.string() },
  handler: async (ctx, { loanId, reminderDate, claimant }) => {
    const id = ctx.db.normalizeId("loans", loanId);
    const loan = id && (await ctx.db.get(id));
    const today = utcToday();
    // Yesterday is accepted so a run that crosses midnight keeps its key.
    const validDate =
      isIsoDate(reminderDate) && reminderDate <= today && reminderDate >= addDays(today, -1);
    if (!loan || !validDate) return null;

    // The tool may have come back between the overdue fetch and this call.
    if (loan.status !== "approved" || loan.endDate >= reminderDate) {
      return { claimed: false as const, reason: "not_overdue" };
    }

    // Read and insert are one serializable transaction, so there is exactly one
    // row per loan and day even when two workflow runs overlap.
    const dedupeKey = reminderKey(loan._id, reminderDate);
    const find = () =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
        .unique();
    let event = await find();
    if (!event) {
      await ctx.db.insert("automationEvents", {
        loanId: loan._id,
        recipientId: loan.borrowerId,
        type: "reminder.overdue",
        dedupeKey,
        status: "queued",
        attempts: 1,
        updatedAt: Date.now(),
      });
      event = await find();
    }
    return await grantClaim(ctx, event!, loan, claimant);
  },
});

/** Idempotent write-back: repeating a call changes nothing and still succeeds. */
export const recordResult = internalMutation({
  args: {
    eventId: v.string(),
    claimant: v.string(),
    outcome: v.union(v.literal("delivered"), v.literal("failed")),
  },
  handler: async (ctx, { eventId, claimant, outcome }) => {
    const id = ctx.db.normalizeId("automationEvents", eventId);
    const event = id && (await ctx.db.get(id));
    if (!event) return null;
    if (event.status === "delivered") return { applied: false };

    if (outcome === "delivered") {
      // Accepted even after the lease ran out: the message did go out.
      await ctx.db.patch(event._id, {
        status: "delivered",
        updatedAt: Date.now(),
        claimant: undefined,
        claimExpiresAt: undefined,
        lastError: undefined,
      });
      return { applied: true };
    }

    // A failure only counts while the reporting execution still holds the claim.
    if (event.status !== "sending" || event.claimant !== claimant) return { applied: false };
    await retryOrFail(ctx, event, "send_failed", event.type !== "reminder.overdue");
    return { applied: true };
  },
});

export const recordWorkflowFailure = internalMutation({
  args: { executionId: v.string(), workflowName: v.string(), failedNode: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("workflowFailures")
      .withIndex("by_executionId", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (existing) return { applied: false };
    console.error("n8n workflow failed", args);
    await ctx.db.insert("workflowFailures", args);
    return { applied: true };
  },
});
