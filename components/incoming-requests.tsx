"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/dates";
import { groupLoans, type Loan } from "@/lib/loans";
import { useAction } from "@/lib/use-action";
import { buttonClass } from "./button-class";
import { LoanCard, LoanGroup } from "./loan-card";
import { Button, Empty, ErrorText, Loading, PageHeader } from "./ui";

export function IncomingRequests() {
  const loans = useQuery(api.loans.incoming, {});
  const groups = groupLoans(loans ?? [], useToday());
  const row = (loan: Loan) => <IncomingRow key={loan.id} loan={loan} />;
  return (
    <>
      <PageHeader title="Incoming requests" />
      {!loans ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty
          action={
            <Link href="/listings" className={buttonClass("primary")}>
              Go to my listings
            </Link>
          }
        >
          No one has asked yet. The more you list, the sooner someone will.
        </Empty>
      ) : (
        <>
          <LoanGroup title="Needs your answer" loans={groups.waiting}>
            {row}
          </LoanGroup>
          <LoanGroup title="Out now" loans={groups.out}>
            {row}
          </LoanGroup>
          <LoanGroup title="Coming up" loans={groups.upcoming}>
            {row}
          </LoanGroup>
          <LoanGroup title="Past" loans={groups.past}>
            {row}
          </LoanGroup>
        </>
      )}
    </>
  );
}

function IncomingRow({ loan }: { loan: Loan }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const { run, pending, error } = useAction();
  const { id: loanId, counterpartName } = loan;
  return (
    <LoanCard loan={loan} people={`for ${counterpartName}`}>
      <div>
        <div className="flex gap-2">
          {loan.status === "pending" && (
            <>
              <Button
                disabled={pending}
                onClick={() =>
                  void run(() => approve({ loanId }), `Approved for ${counterpartName}.`)
                }
              >
                Approve
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => void run(() => decline({ loanId }), "Request declined.")}
              >
                Decline
              </Button>
            </>
          )}
          {loan.status === "approved" && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                void run(() => markReturned({ loanId }), `${loan.toolName} is back on the wall.`)
              }
            >
              Mark as returned
            </Button>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </LoanCard>
  );
}
