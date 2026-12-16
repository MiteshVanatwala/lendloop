"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useAction } from "@/lib/use-action";
import { LoanCard, LoanList } from "./loan-card";
import { Button, Empty, ErrorText, Loading, PageHeader } from "./ui";

export function IncomingRequests() {
  const loans = useQuery(api.loans.incoming, {});
  return (
    <>
      <PageHeader title="Incoming requests" />
      {!loans ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No one has asked to borrow your tools yet.</Empty>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <IncomingRow key={loan.id} loan={loan} />
          ))}
        </LoanList>
      )}
    </>
  );
}

function IncomingRow({ loan }: { loan: FunctionReturnType<typeof api.loans.incoming>[number] }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const { run, pending, error } = useAction();
  const loanId = loan.id;
  return (
    <LoanCard loan={loan} people={`for ${loan.counterpartName}`}>
      <div>
        <div className="flex gap-2">
          {loan.status === "pending" && (
            <>
              <Button disabled={pending} onClick={() => void run(() => approve({ loanId }))}>
                Approve
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => void run(() => decline({ loanId }))}
              >
                Decline
              </Button>
            </>
          )}
          {loan.status === "approved" && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => void run(() => markReturned({ loanId }))}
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
