import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type RequestEventType = Exclude<Doc<"automationEvents">["type"], "reminder.overdue">;

/**
 * Transactional outbox: the event row and the scheduled dispatch commit together
 * with the loan change, so a status change can never lose its notification.
 */
export async function enqueueEvent(
  ctx: MutationCtx,
  args: { loanId: Id<"loans">; recipientId: Id<"users">; type: RequestEventType },
): Promise<void> {
  const dedupeKey = `${args.loanId}:${args.type}`;
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
    .unique();
  if (existing) return;

  const eventId = await ctx.db.insert("automationEvents", {
    ...args,
    dedupeKey,
    status: "queued",
    attempts: 0,
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.automationDispatch.dispatch, { eventId });
}

/** What the UI shows on a loan. Leaves out recipients, claims and error detail. */
export async function loanActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(5);
  return events.map((event) => ({
    id: event._id,
    type: event.type,
    status: event.status,
    at: event.updatedAt,
  }));
}
