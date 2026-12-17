"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { timeAgo, useToday } from "@/lib/dates";
import { groupLoans } from "@/lib/loans";
import { useAction } from "@/lib/use-action";
import { LoanCard } from "./loan-card";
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
      <Summary />
      <div className="mt-10 space-y-10">
        <Failures />
        <Members />
        <Loans />
      </div>
    </>
  );
}

function Summary() {
  const today = useToday();
  const loans = useQuery(api.admin.loans, {});
  const failures = useQuery(api.admin.automationFailures, {});
  if (!loans || !failures) return null;
  const { waiting, out } = groupLoans(loans, today);
  const overdue = out.filter((loan) => loan.endDate < today).length;
  const failed = failures.notifications.length + failures.workflows.length;
  const stats = [
    { label: "Waiting for an answer", value: waiting.length, alert: false },
    { label: "Out now", value: out.length, alert: false },
    { label: "Overdue", value: overdue, alert: overdue > 0 },
    { label: "Recent automation failures", value: failed, alert: failed > 0 },
  ];
  return (
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {stats.map(({ label, value, alert }) => (
        <div
          key={label}
          className="flex flex-col-reverse justify-end rounded-xl border border-line bg-white p-4"
        >
          <dt className="text-sm text-muted">{label}</dt>
          <dd className={`text-3xl font-bold ${alert ? "text-red-700" : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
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
        <ul className="divide-y divide-red-100 rounded-xl border border-red-200 bg-white text-sm">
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
        <ul className="divide-y divide-line rounded-xl border border-line bg-white">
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
          void run(
            () => setTrusted({ userId: member.id, trusted: !member.trustedLender }),
            member.trustedLender
              ? `Trust mark removed from ${member.name}.`
              : `${member.name} is now a Trusted Lender.`,
          )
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
        <ul className="space-y-4">
          {loans.map((loan) => (
            <LoanCard
              key={loan.id}
              loan={loan}
              people={`${loan.lenderName} to ${loan.borrowerName}`}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}
