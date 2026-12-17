import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { daysBetween } from "@/convex/lib/dates";

export type Loan = FunctionReturnType<typeof api.loans.incoming>[number];
type Timing = { text: string; tone: "neutral" | "green" | "amber" | "red" };

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/** The one thing to know about a loan today. */
export function loanTiming(
  loan: Pick<Loan, "status" | "startDate" | "endDate">,
  today: string,
): Timing {
  switch (loan.status) {
    case "pending":
      return { text: "Waiting for an answer", tone: "amber" };
    case "declined":
      return { text: "Declined", tone: "neutral" };
    case "cancelled":
      return { text: "Cancelled", tone: "neutral" };
    case "returned":
      return { text: "Returned", tone: "neutral" };
    case "approved": {
      if (loan.startDate > today) {
        return { text: `Starts in ${days(daysBetween(today, loan.startDate))}`, tone: "green" };
      }
      const left = daysBetween(today, loan.endDate);
      if (left < 0) return { text: `${days(-left)} overdue`, tone: "red" };
      if (left === 0) return { text: "Due today", tone: "amber" };
      return { text: `${days(left)} left`, tone: "green" };
    }
  }
}

export function groupLoans<T extends Pick<Loan, "status" | "startDate">>(
  loans: T[],
  today: string,
) {
  const approved = loans.filter((loan) => loan.status === "approved");
  return {
    waiting: loans.filter((loan) => loan.status === "pending"),
    out: approved.filter((loan) => loan.startDate <= today),
    upcoming: approved.filter((loan) => loan.startDate > today),
    past: loans.filter((loan) => loan.status !== "pending" && loan.status !== "approved"),
  };
}
