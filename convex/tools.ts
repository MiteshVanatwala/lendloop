import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { fail, requireUser } from "./lib/auth";
import { toolAvailability } from "./lib/availability";
import { LIMITS } from "./lib/constants";
import { isIsoDate } from "./lib/dates";
import { enqueueEvent } from "./lib/events";
import { categoryValidator, conditionValidator } from "./schema";

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

function cleanFields<T extends { name: string; description: string }>(fields: T): T {
  const name = fields.name.trim();
  const description = fields.description.trim();
  if (!name || name.length > LIMITS.toolName) {
    fail("INVALID", `Name must be 1 to ${LIMITS.toolName} characters.`);
  }
  if (!description || description.length > LIMITS.toolDescription) {
    fail("INVALID", `Description must be 1 to ${LIMITS.toolDescription} characters.`);
  }
  return { ...fields, name, description };
}

function assertDate(today: string) {
  if (!isIsoDate(today)) fail("INVALID", "Invalid date.");
}

/** The only unauthenticated query. Returns a name and category, not even an id. */
export const publicList = query({
  args: { today: v.string() },
  returns: v.array(v.object({ name: v.string(), category: categoryValidator })),
  handler: async (ctx, { today }) => {
    assertDate(today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .order("desc")
      .take(60);
    const states = await Promise.all(
      tools.map((tool) => toolAvailability(ctx, tool._id, today)),
    );
    return tools
      .filter((_, i) => states[i]?.state === "available")
      .map(({ name, category }) => ({ name, category }));
  },
});

export const browse = query({
  args: {
    today: v.string(),
    category: v.optional(categoryValidator),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { today, category, paginationOpts }) => {
    const me = await requireUser(ctx);
    assertDate(today);
    const tools = category
      ? ctx.db
          .query("tools")
          .withIndex("by_removed_category", (q) =>
            q.eq("removed", false).eq("category", category),
          )
      : ctx.db.query("tools").withIndex("by_removed", (q) => q.eq("removed", false));
    const result = await tools.order("desc").paginate(paginationOpts);

    const page = await Promise.all(
      result.page.map(async (tool) => {
        const [owner, availability] = await Promise.all([
          ctx.db.get(tool.ownerId),
          toolAvailability(ctx, tool._id, today),
        ]);
        return {
          id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          lender: { name: owner?.name ?? "Neighbor", trusted: owner?.trustedLender ?? false },
          isMine: tool.ownerId === me._id,
          availability,
        };
      }),
    );
    return { ...result, page };
  },
});

/** The days a tool is spoken for. Says nothing about who has it. */
export const takenDates = query({
  args: { toolId: v.id("tools"), today: v.string() },
  returns: v.array(v.object({ startDate: v.string(), endDate: v.string() })),
  handler: async (ctx, { toolId, today }) => {
    await requireUser(ctx);
    assertDate(today);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) return [];
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
      .collect();
    return approved
      .map(({ startDate, endDate }) => ({
        startDate,
        // Overdue means still out, the same rule loans.request enforces.
        endDate: endDate < today ? today : endDate,
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  },
});

export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requireUser(ctx);
    assertDate(today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_removed", (q) => q.eq("ownerId", me._id).eq("removed", false))
      .order("desc")
      .take(100);
    return await Promise.all(
      tools.map(async (tool) => ({
        id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availability: await toolAvailability(ctx, tool._id, today),
      })),
    );
  },
});

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    await ctx.db.insert("tools", { ...cleanFields(args), ownerId: me._id, removed: false });
  },
});

/** Loads a live tool the caller owns. Admins get no pass here: they may remove, not edit. */
async function requireOwnTool(ctx: MutationCtx, toolId: Id<"tools">): Promise<Doc<"tools">> {
  const me = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removed) fail("NOT_FOUND", "This listing no longer exists.");
  if (tool.ownerId !== me._id) fail("FORBIDDEN", "You can only change your own listings.");
  return tool;
}

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...fields }) => {
    const tool = await requireOwnTool(ctx, toolId);
    await ctx.db.patch(tool._id, cleanFields(fields));
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const tool = await requireOwnTool(ctx, toolId);
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "approved"))
      .first();
    if (approved) {
      fail("CONFLICT", "This tool has an approved loan. Mark it as returned first.");
    }
    await retireTool(ctx, tool, tool.ownerId);
  },
});

/** Hides a listing and declines its open requests, telling each borrower. */
export async function retireTool(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  removedBy: Id<"users">,
): Promise<void> {
  await ctx.db.patch(tool._id, { removed: true, removedBy });
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
    .collect();
  for (const loan of pending) {
    await ctx.db.patch(loan._id, { status: "declined", decidedAt: Date.now() });
    await enqueueEvent(ctx, {
      loanId: loan._id,
      recipientId: loan.borrowerId,
      type: "request.declined",
    });
  }
}
