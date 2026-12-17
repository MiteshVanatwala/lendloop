import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { fail, requireUser } from "./lib/auth";
import { LIMITS } from "./lib/constants";
import { addDays, daysBetween, isIsoDate, rangesOverlap, utcToday } from "./lib/dates";
import { enqueueEvent, loanActivity } from "./lib/events";

const LIST_LIMIT = 100;

/**
 * Rejects dates that collide with an approved loan. An overdue tool is still
 * out, so its loan is treated as running until at least today.
 */
async function assertToolFree(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  range: { startDate: string; endDate: string },
) {
  const today = utcToday();
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
  const clash = approved.some((loan) =>
    rangesOverlap(range, {
      startDate: loan.startDate,
      endDate: loan.endDate < today ? today : loan.endDate,
    }),
  );
  if (clash) fail("CONFLICT", "The tool is already lent out for some of those days.");
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) fail("NOT_FOUND", "This listing no longer exists.");
    if (tool.ownerId === me._id) fail("INVALID", "This is your own tool.");

    if (!isIsoDate(startDate) || !isIsoDate(endDate)) fail("INVALID", "Pick valid dates.");
    if (endDate < startDate) fail("INVALID", "The return date is before the start date.");
    // One day of slack: it can still be "yesterday" for neighbors west of UTC.
    const today = utcToday();
    if (startDate < addDays(today, -1)) fail("INVALID", "The start date is in the past.");
    if (startDate > addDays(today, LIMITS.advanceDays)) {
      fail("INVALID", `Loans can start at most ${LIMITS.advanceDays} days ahead.`);
    }
    if (daysBetween(startDate, endDate) + 1 > LIMITS.loanDays) {
      fail("INVALID", `Loans can last at most ${LIMITS.loanDays} days.`);
    }

    await assertToolFree(ctx, toolId, { startDate, endDate });
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .collect();
    if (pending.some((loan) => loan.borrowerId === me._id)) {
      fail("CONFLICT", "You already have a pending request for this tool.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueueEvent(ctx, { loanId, recipientId: tool.ownerId, type: "request.created" });
  },
});

/** Loads a loan the caller may act on as `party`, in the status the action needs. */
async function requireLoan(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  party: "ownerId" | "borrowerId",
  status: Doc<"loans">["status"],
): Promise<Doc<"loans">> {
  const me = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  // The same answer for "missing" and "not yours", so ids can't be probed.
  if (!loan || loan[party] !== me._id) fail("NOT_FOUND", "Request not found.");
  if (loan.status !== status) fail("CONFLICT", `This request is already ${loan.status}.`);
  return loan;
}

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "ownerId", "pending");
    if (loan.endDate < utcToday()) {
      fail("CONFLICT", "These dates have passed. Decline the request instead.");
    }
    // Convex mutations are serializable, so two approvals can't both pass this check.
    await assertToolFree(ctx, loan.toolId, loan);
    await ctx.db.patch(loanId, { status: "approved", decidedAt: Date.now() });
    await enqueueEvent(ctx, { loanId, recipientId: loan.borrowerId, type: "request.approved" });
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "ownerId", "pending");
    await ctx.db.patch(loanId, { status: "declined", decidedAt: Date.now() });
    await enqueueEvent(ctx, { loanId, recipientId: loan.borrowerId, type: "request.declined" });
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "borrowerId", "pending");
    await ctx.db.patch(loanId, { status: "cancelled" });
    await enqueueEvent(ctx, { loanId, recipientId: loan.ownerId, type: "request.cancelled" });
  },
});

/** Only the lender can confirm that the tool is back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "ownerId", "approved");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await enqueueEvent(ctx, { loanId, recipientId: loan.borrowerId, type: "loan.returned" });
  },
});

async function toLoanView(ctx: QueryCtx, loan: Doc<"loans">, counterpartId: Id<"users">) {
  const [counterpart, tool, activity] = await Promise.all([
    ctx.db.get(counterpartId),
    ctx.db.get(loan.toolId),
    loanActivity(ctx, loan._id),
  ]);
  return {
    id: loan._id,
    toolName: loan.toolName,
    category: tool?.category ?? ("other" as const),
    counterpartName: counterpart?.name ?? "Neighbor",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    activity,
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toLoanView(ctx, loan, loan.ownerId)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toLoanView(ctx, loan, loan.borrowerId)));
  },
});
