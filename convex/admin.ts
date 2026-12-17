import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib/auth";
import { loanActivity } from "./lib/events";
import { retireTool } from "./tools";

const LIST_LIMIT = 100;

export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const admin = await requireAdmin(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) fail("NOT_FOUND", "This listing no longer exists.");
    // A loan already under way carries on, so the lender can still mark it returned.
    await retireTool(ctx, tool, admin._id);
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get(userId))) fail("NOT_FOUND", "Member not found.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

export const loans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(LIST_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, borrower, activity] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
          loanActivity(ctx, loan._id),
        ]);
        return {
          id: loan._id,
          toolName: loan.toolName,
          category: tool?.category ?? ("other" as const),
          lenderName: owner?.name ?? "Neighbor",
          borrowerName: borrower?.name ?? "Neighbor",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          activity,
        };
      }),
    );
  },
});

/** Email is included here because first names alone can't tell two members apart. */
export const members = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").order("desc").take(LIST_LIMIT);
    return users.map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      trustedLender: user.trustedLender,
    }));
  },
});

/** Both kinds of automation failure: notifications that gave up, and failed n8n runs. */
export const automationFailures = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [events, workflows] = await Promise.all([
      ctx.db
        .query("automationEvents")
        .withIndex("by_status_updatedAt", (q) => q.eq("status", "failed"))
        .order("desc")
        .take(20),
      ctx.db.query("workflowFailures").order("desc").take(20),
    ]);
    return {
      notifications: events.map((event) => ({
        id: event._id,
        type: event.type,
        attempts: event.attempts,
        error: event.lastError ?? "unknown",
        at: event.updatedAt,
      })),
      workflows: workflows.map((failure) => ({
        id: failure._id,
        workflowName: failure.workflowName,
        failedNode: failure.failedNode,
        executionId: failure.executionId,
        at: failure._creationTime,
      })),
    };
  },
});
