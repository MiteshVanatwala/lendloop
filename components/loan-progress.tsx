import { formatDay, timeAgo } from "@/lib/dates";
import type { Loan } from "@/lib/loans";

type Activity = Loan["activity"][number];
type State = "done" | "current" | "late" | "todo";

const NOTICES: Record<Activity["type"], string> = {
  "request.created": "Request notice",
  "request.approved": "Approval notice",
  "request.declined": "Decline notice",
  "request.cancelled": "Cancellation notice",
  "loan.returned": "Return confirmation",
  "reminder.overdue": "Reminder",
};

function noticeText({ type, status, at }: Activity): string {
  if (status === "delivered") return `${NOTICES[type]} sent ${timeAgo(at)}`;
  if (status === "failed") return `${NOTICES[type]} could not be sent`;
  return `${NOTICES[type]} is on its way`;
}

function stepsFor(
  loan: Pick<Loan, "status" | "endDate">,
  overdue: boolean,
): { label: string; state: State; notice: Activity["type"] }[] {
  const { status } = loan;
  const requested = { label: "Requested", state: "done", notice: "request.created" } as const;
  if (status === "declined") {
    return [requested, { label: "Declined", state: "done", notice: "request.declined" }];
  }
  if (status === "cancelled") {
    return [requested, { label: "Cancelled", state: "done", notice: "request.cancelled" }];
  }
  const returned = status === "returned";
  const approved = status === "approved" || returned;
  return [
    requested,
    {
      label: approved ? "Approved" : "Approval",
      state: approved ? "done" : "current",
      notice: "request.approved",
    },
    {
      label: `Due ${formatDay(loan.endDate)}`,
      state: returned ? "done" : overdue ? "late" : approved ? "current" : "todo",
      notice: "reminder.overdue",
    },
    { label: "Returned", state: returned ? "done" : "todo", notice: "loan.returned" },
  ];
}

const DOTS: Record<State, string> = {
  done: "border-brand bg-brand",
  current: "border-brand bg-white",
  late: "border-red-600 bg-red-600",
  todo: "border-line bg-white",
};
const STATE_TEXT: Record<State, string> = {
  done: "done",
  current: "in progress",
  late: "overdue",
  todo: "not yet",
};

/** Where the loan stands, with each automated email under the step it belongs to. */
export function LoanProgress({
  loan,
  overdue,
}: {
  loan: Pick<Loan, "status" | "endDate" | "activity">;
  overdue: boolean;
}) {
  const steps = stepsFor(loan, overdue);
  return (
    <ol aria-label="Loan progress" className="mt-4 grid gap-y-3 sm:grid-cols-4">
      {steps.map((step, index) => {
        // Newest first, so this is the latest reminder when there are several.
        const notice = loan.activity.find((entry) => entry.type === step.notice);
        const next = steps[index + 1];
        return (
          <li key={step.label} className="relative pl-6 sm:pt-6 sm:pr-3 sm:pl-0">
            <span
              aria-hidden="true"
              className={`absolute top-1 left-0 size-3.5 rounded-full border-2 sm:top-0 ${DOTS[step.state]}`}
            />
            {next && (
              <span
                aria-hidden="true"
                className={`absolute top-5.5 left-1.5 h-[calc(100%-0.625rem)] w-0.5 sm:top-1.5 sm:left-5 sm:h-0.5 sm:w-[calc(100%-1.625rem)] ${next.state === "todo" ? "bg-line" : next.state === "late" ? "bg-red-600" : "bg-brand"}`}
              />
            )}
            <p
              className={`text-sm font-medium ${step.state === "todo" ? "text-muted" : step.state === "late" ? "text-red-700" : ""}`}
            >
              {step.label}
              <span className="sr-only">, {STATE_TEXT[step.state]}</span>
            </p>
            {notice && (
              <p
                className={`mt-0.5 text-xs ${notice.status === "failed" ? "text-red-700" : "text-muted"}`}
              >
                {noticeText(notice)}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
