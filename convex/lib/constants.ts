/** Shared by the Convex functions and the Next.js UI. Keep free of server-only imports. */

export const CATEGORIES = [
  "power tools",
  "hand tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ["like new", "good", "fair", "well used"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const LIMITS = {
  toolName: 80,
  toolDescription: 500,
  loanDays: 60,
  /** How far ahead a loan may start. */
  advanceDays: 180,
} as const;
