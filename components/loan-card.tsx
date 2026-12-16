import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "@/convex/_generated/api";
import { formatDay, timeAgo, useToday } from "@/lib/dates";
import { Badge } from "./ui";

type Loan = FunctionReturnType<typeof api.loans.incoming>[number];
type Activity = Loan["activity"][number];

const ACTIVITY_LABELS: Record<Activity["type"], string> = {
  "request.created": "Request notice",
  "request.approved": "Approval notice",
  "request.declined": "Decline notice",
  "request.cancelled": "Cancellation notice",
  "loan.returned": "Return confirmation",
  "reminder.overdue": "Reminder",
};

function activityText({ type, status, at }: Activity): string {
  const label = ACTIVITY_LABELS[type];
  if (status === "delivered") return `${label} sent ${timeAgo(at)}`;
  if (status === "failed") return `${label} could not be sent`;
  return `${label} is on its way`;
}

export function LoanCard({
  loan,
  people,
  children,
}: {
  loan: Pick<Loan, "toolName" | "startDate" | "endDate" | "status" | "activity">;
  people: string;
  children?: ReactNode;
}) {
  const today = useToday();
  const overdue = loan.status === "approved" && loan.endDate < today;
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold break-words">{loan.toolName}</h2>
          <StatusBadge status={loan.status} overdue={overdue} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {formatDay(loan.startDate)} to {formatDay(loan.endDate)} · {people}
        </p>
        {loan.activity.length > 0 && (
          <ul aria-label="Automation activity" className="mt-2 space-y-0.5 text-xs text-muted">
            {loan.activity.map((entry) => (
              <li key={entry.id} className={entry.status === "failed" ? "text-red-700" : ""}>
                {activityText(entry)}
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </li>
  );
}

function StatusBadge({ status, overdue }: { status: Loan["status"]; overdue: boolean }) {
  if (overdue) return <Badge tone="red">Overdue</Badge>;
  switch (status) {
    case "pending":
      return <Badge tone="amber">Pending</Badge>;
    case "approved":
      return <Badge tone="green">Approved</Badge>;
    case "declined":
      return <Badge tone="neutral">Declined</Badge>;
    case "cancelled":
      return <Badge tone="neutral">Cancelled</Badge>;
    case "returned":
      return <Badge tone="neutral">Returned</Badge>;
  }
}

export function LoanList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line rounded-lg border border-line bg-white">{children}</ul>;
}
