import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export type Availability =
  | { state: "available" }
  | { state: "reserved"; from: string }
  | { state: "on_loan"; until: string; overdue: boolean };

/**
 * `today` is a parameter, not Date.now(), so query results stay cacheable and
 * a page left open past midnight re-subscribes with the new day.
 */
export async function toolAvailability(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  today: string,
): Promise<Availability> {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();

  const current = approved.find((loan) => loan.startDate <= today);
  if (current) {
    return { state: "on_loan", until: current.endDate, overdue: current.endDate < today };
  }
  const next = approved.map((loan) => loan.startDate).sort()[0];
  return next ? { state: "reserved", from: next } : { state: "available" };
}
