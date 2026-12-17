"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/dates";
import { groupLoans, type Loan } from "@/lib/loans";
import { useAction } from "@/lib/use-action";
import { buttonClass } from "./button-class";
import { LoanCard, LoanGroup } from "./loan-card";
import { ConfirmButton, Empty, ErrorText, Loading, PageHeader } from "./ui";

export function MyRequests() {
  const loans = useQuery(api.loans.myRequests, {});
  const groups = groupLoans(loans ?? [], useToday());
  const row = (loan: Loan) => <RequestRow key={loan.id} loan={loan} />;
  return (
    <>
      <PageHeader title="My requests" />
      {!loans ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty
          action={
            <Link href="/tools" className={buttonClass("primary")}>
              Browse tools
            </Link>
          }
        >
          You haven’t asked to borrow anything yet.
        </Empty>
      ) : (
        <>
          <LoanGroup title="With you now" loans={groups.out}>
            {row}
          </LoanGroup>
          <LoanGroup title="Waiting for an answer" loans={groups.waiting}>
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

function RequestRow({ loan }: { loan: Loan }) {
  const cancel = useMutation(api.loans.cancel);
  const { run, pending, error } = useAction();
  return (
    <LoanCard loan={loan} people={`from ${loan.counterpartName}`}>
      {loan.status === "pending" && (
        <div>
          <ConfirmButton
            confirmLabel="Cancel this request?"
            disabled={pending}
            onConfirm={() => void run(() => cancel({ loanId: loan.id }), "Request cancelled.")}
          >
            Cancel request
          </ConfirmButton>
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </LoanCard>
  );
}
