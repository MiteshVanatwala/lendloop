"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useAction } from "@/lib/use-action";
import { LoanCard, LoanList } from "./loan-card";
import { ConfirmButton, Empty, ErrorText, Loading, PageHeader } from "./ui";

export function MyRequests() {
  const loans = useQuery(api.loans.myRequests, {});
  return (
    <>
      <PageHeader title="My requests" />
      {!loans ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>You haven’t asked to borrow anything yet.</Empty>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <RequestRow key={loan.id} loan={loan} />
          ))}
        </LoanList>
      )}
    </>
  );
}

function RequestRow({ loan }: { loan: FunctionReturnType<typeof api.loans.myRequests>[number] }) {
  const cancel = useMutation(api.loans.cancel);
  const { run, pending, error } = useAction();
  return (
    <LoanCard loan={loan} people={`from ${loan.counterpartName}`}>
      {loan.status === "pending" && (
        <div>
          <ConfirmButton
            confirmLabel="Cancel this request?"
            disabled={pending}
            onConfirm={() => void run(() => cancel({ loanId: loan.id }))}
          >
            Cancel request
          </ConfirmButton>
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </LoanCard>
  );
}
