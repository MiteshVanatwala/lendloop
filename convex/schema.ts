import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS } from "./lib/constants";

export const categoryValidator = v.union(...CATEGORIES.map((c) => v.literal(c)));
export const conditionValidator = v.union(...CONDITIONS.map((c) => v.literal(c)));

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const eventTypeValidator = v.union(
  v.literal("request.created"),
  v.literal("request.approved"),
  v.literal("request.declined"),
  v.literal("request.cancelled"),
  v.literal("loan.returned"),
  v.literal("reminder.overdue"),
);

export const eventStatusValidator = v.union(
  v.literal("queued"), // written by the mutation, not yet accepted by n8n
  v.literal("dispatched"), // n8n verified the signature and answered 202
  v.literal("sending"), // an n8n execution holds the claim and is sending
  v.literal("delivered"), // terminal
  v.literal("failed"), // terminal: out of attempts, shown to admins
);

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    // Removal is a soft delete so loan history keeps its reference.
    removed: v.boolean(),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_removed", ["removed"])
    .index("by_removed_category", ["removed", "category"])
    .index("by_owner_removed", ["ownerId", "removed"]),

  // A loan is a borrow request that moves through its statuses.
  loans: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(), // snapshot, so history survives renames
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  /**
   * Outbox and activity log for everything n8n sends. Holds no contact details:
   * those are looked up at the moment a claim is granted.
   */
  automationEvents: defineTable({
    loanId: v.id("loans"),
    recipientId: v.id("users"),
    type: eventTypeValidator,
    // One row per loan and status change, or per loan and day for reminders.
    dedupeKey: v.string(),
    status: eventStatusValidator,
    attempts: v.number(),
    updatedAt: v.number(),
    claimant: v.optional(v.string()),
    claimExpiresAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_loan", ["loanId"])
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_status_updatedAt", ["status", "updatedAt"]),

  /** Failed n8n executions, reported by the n8n error workflow. */
  workflowFailures: defineTable({
    executionId: v.string(),
    workflowName: v.string(),
    failedNode: v.string(),
  }).index("by_executionId", ["executionId"]),
});
