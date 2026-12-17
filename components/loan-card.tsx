import type { ReactNode } from "react";
import { formatDay, useToday } from "@/lib/dates";
import { loanTiming, type Loan } from "@/lib/loans";
import { LoanProgress } from "./loan-progress";
import { ToolTile } from "./tool-drawing";
import { Badge } from "./ui";

export function LoanCard({
  loan,
  people,
  children,
}: {
  loan: Pick<Loan, "toolName" | "category" | "startDate" | "endDate" | "status" | "activity">;
  people: string;
  children?: ReactNode;
}) {
  const today = useToday();
  const timing = loanTiming(loan, today);
  const away = loan.status === "approved" && loan.startDate <= today;
  return (
    <li className="rounded-xl border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-4">
        <ToolTile category={loan.category} away={away} />
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-lg font-semibold break-words">{loan.toolName}</h3>
            <Badge tone={timing.tone}>{timing.text}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-muted">
            {formatDay(loan.startDate)} to {formatDay(loan.endDate)}, {people}
          </p>
        </div>
        {children}
      </div>
      <LoanProgress loan={loan} overdue={timing.tone === "red"} />
    </li>
  );
}

/** A titled group that disappears when it has nothing in it. */
export function LoanGroup<T extends { id: string }>({
  title,
  loans,
  children,
}: {
  title: string;
  loans: T[];
  children: (loan: T) => ReactNode;
}) {
  if (loans.length === 0) return null;
  return (
    <section className="mt-8 first-of-type:mt-0">
      <h2 className="mb-3 font-semibold">
        {title} <span className="font-normal text-muted">({loans.length})</span>
      </h2>
      <ul className="space-y-4">{loans.map(children)}</ul>
    </section>
  );
}
