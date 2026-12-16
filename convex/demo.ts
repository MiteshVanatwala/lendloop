import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { addDays, utcToday } from "./lib/dates";

/**
 * Local demo helpers. Internal, so they run only from the CLI or dashboard:
 *   npx convex run demo:seed
 *   npx convex run demo:makeOverdue '{"toolName":"Circular saw"}'
 */

const NEIGHBORS = [
  { key: "ada", name: "Ada", trustedLender: true },
  { key: "bruno", name: "Bruno", trustedLender: false },
] as const;

const TOOLS = [
  ["ada", "Cordless drill", "power tools", "good", "18V with two batteries and a bit set."],
  ["ada", "Hedge trimmer", "garden", "good", "Electric, 50 cm blade. Extension lead included."],
  ["ada", "Stand mixer", "kitchen", "like new", "5 litre bowl with dough hook and whisk."],
  ["ada", "Pressure washer", "cleaning", "fair", "Works well. The hose has a small kink."],
  ["bruno", "4-person tent", "camping", "good", "Waterproof, packs down to 60 cm."],
  ["bruno", "Socket set", "hand tools", "well used", "Metric, 8 to 24 mm. The 13 mm is missing."],
  ["bruno", "Camp stove", "camping", "like new", "Two burners. Bring your own gas canister."],
] as const;

/** Sample neighbors can't sign in: no Clerk token carries these identifiers. */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query("tools").first()) return "Skipped: there are already listings.";
    const ids = new Map<string, Awaited<ReturnType<typeof insertNeighbor>>>();
    async function insertNeighbor(neighbor: (typeof NEIGHBORS)[number]) {
      return await ctx.db.insert("users", {
        tokenIdentifier: `demo|${neighbor.key}`,
        name: neighbor.name,
        email: `${neighbor.key}@neighbors.example`,
        role: "user",
        trustedLender: neighbor.trustedLender,
      });
    }
    for (const neighbor of NEIGHBORS) ids.set(neighbor.key, await insertNeighbor(neighbor));
    for (const [owner, name, category, condition, description] of TOOLS) {
      await ctx.db.insert("tools", {
        ownerId: ids.get(owner)!,
        name,
        category,
        condition,
        description,
        removed: false,
      });
    }

    // One loan that is already overdue, so the reminder workflow has work to do.
    const tent = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) => q.eq("removed", false).eq("category", "camping"))
      .first();
    const today = utcToday();
    await ctx.db.insert("loans", {
      toolId: tent!._id,
      toolName: tent!.name,
      ownerId: tent!.ownerId,
      borrowerId: ids.get("ada")!,
      startDate: addDays(today, -6),
      endDate: addDays(today, -2),
      status: "approved",
      decidedAt: Date.now(),
    });
    return `Added ${NEIGHBORS.length} neighbors, ${TOOLS.length} tools and 1 overdue loan.`;
  },
});

/** Moves an approved loan into the past, since the app refuses past dates. */
export const makeOverdue = internalMutation({
  args: { toolName: v.string() },
  handler: async (ctx, { toolName }) => {
    const today = utcToday();
    const loan = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").gte("endDate", today))
      .filter((q) => q.eq(q.field("toolName"), toolName))
      .first();
    if (!loan) throw new Error(`No current approved loan for "${toolName}".`);
    await ctx.db.patch(loan._id, { startDate: addDays(today, -5), endDate: addDays(today, -2) });
    return `The "${toolName}" loan is now 2 days overdue.`;
  },
});
