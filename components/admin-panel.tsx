"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { timeAgo } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { LoanCard, LoanList } from "./loan-card";
import { Badge, Button, Empty, ErrorText, Loading, PageHeader } from "./ui";

export function AdminPanel() {
  const me = useQuery(api.users.me, {});
  if (!me) return <Loading />;
  if (me.role !== "admin") return <Empty>This page is for admins only.</Empty>;
  return (
    <>
      <PageHeader title="Admin" />
      <p className="-mt-3 mb-8 text-sm text-muted">
        To remove a listing, use the Remove button in Browse.
      </p>
      <div className="space-y-10">
        <Failures />
        <Members />
        <Loans />
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Failures() {
  const failures = useQuery(api.admin.automationFailures, {});
  if (!failures) return null;
  const { notifications, workflows } = failures;
  return (
    <Section title="Automation failures">
      {notifications.length + workflows.length === 0 ? (
        <p className="text-sm text-muted">None. Failed notifications and n8n runs appear here.</p>
      ) : (
        <ul className="divide-y divide-red-100 rounded-lg border border-red-200 bg-white text-sm">
          {notifications.map((item) => (
            <li key={item.id} className="p-3">
              <strong>{item.type}</strong> gave up after {item.attempts}{" "}
              {item.attempts === 1 ? "attempt" : "attempts"} ({item.error}), {timeAgo(item.at)}
            </li>
          ))}
          {workflows.map((item) => (
            <li key={item.id} className="p-3">
              <strong>{item.workflowName}</strong> failed at “{item.failedNode}”, n8n execution{" "}
              {item.executionId}, {timeAgo(item.at)}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Members() {
  const members = useQuery(api.admin.members, {});
  return (
    <Section title="Members">
      {!members ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white">
          {members.map((member) => (
            <MemberRow key={member.id} member={member} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function MemberRow({
  member,
}: {
  member: FunctionReturnType<typeof api.admin.members>[number];
}) {
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { run, pending, error } = useAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {member.name}
          {member.role === "admin" && <Badge tone="neutral">Admin</Badge>}
          {member.trustedLender && <Badge tone="green">✓ Trusted Lender</Badge>}
        </p>
        <p className="text-sm break-all text-muted">{member.email}</p>
        <ErrorText>{error}</ErrorText>
      </div>
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          void run(() => setTrusted({ userId: member.id, trusted: !member.trustedLender }))
        }
      >
        {member.trustedLender ? "Remove trust mark" : "Mark as trusted"}
      </Button>
    </li>
  );
}

function Loans() {
  const loans = useQuery(api.admin.loans, {});
  return (
    <Section title="All loans">
      {!loans ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No loans yet.</Empty>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <LoanCard
              key={loan.id}
              loan={loan}
              people={`${loan.lenderName} to ${loan.borrowerName}`}
            />
          ))}
        </LoanList>
      )}
    </Section>
  );
}
