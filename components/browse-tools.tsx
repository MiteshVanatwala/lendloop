"use client";

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, LIMITS, type Category } from "@/convex/lib/constants";
import { useToday } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { AvailabilityBadge } from "./availability-badge";
import {
  Badge,
  Button,
  ConfirmButton,
  Dialog,
  Empty,
  ErrorText,
  Loading,
  PageHeader,
} from "./ui";

type Tool = FunctionReturnType<typeof api.tools.browse>["page"][number];

export function BrowseTools() {
  const today = useToday();
  const me = useQuery(api.users.me, {});
  const [category, setCategory] = useState<Category | "">("");
  const [requesting, setRequesting] = useState<Tool | null>(null);
  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.browse,
    { today, category: category || undefined },
    { initialNumItems: 24 },
  );

  return (
    <>
      <PageHeader
        title="Browse tools"
        action={
          <label className="flex items-center gap-2 text-sm">
            Category
            <select
              className="field w-auto"
              value={category}
              onChange={(event) => setCategory(event.target.value as Category | "")}
            >
              <option value="">All</option>
              {CATEGORIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        }
      />

      {status === "LoadingFirstPage" ? (
        <Loading />
      ) : results.length === 0 ? (
        <Empty>No tools here yet. List one from “My listings”.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((tool) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              isAdmin={me?.role === "admin"}
              onRequest={() => setRequesting(tool)}
            />
          ))}
        </ul>
      )}

      {status === "CanLoadMore" && (
        <div className="mt-6 text-center">
          <Button variant="secondary" onClick={() => loadMore(24)}>
            Show more
          </Button>
        </div>
      )}

      {requesting && (
        <RequestDialog tool={requesting} today={today} onClose={() => setRequesting(null)} />
      )}
    </>
  );
}

function ToolCard({
  tool,
  isAdmin,
  onRequest,
}: {
  tool: Tool;
  isAdmin: boolean;
  onRequest: () => void;
}) {
  const removeTool = useMutation(api.admin.removeTool);
  const { run, pending, error } = useAction();
  return (
    <li className="flex flex-col rounded-lg border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-semibold break-words">{tool.name}</h2>
        <AvailabilityBadge value={tool.availability} />
      </div>
      <p className="mt-1 text-sm text-muted">
        {tool.category} · {tool.condition}
      </p>
      <p className="mt-3 text-sm break-words">{tool.description}</p>
      <p className="mt-3 mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        {tool.isMine ? "Your listing" : `Lent by ${tool.lender.name}`}
        {tool.lender.trusted && <Badge tone="green">✓ Trusted Lender</Badge>}
      </p>
      <div className="mt-auto flex flex-wrap gap-2">
        {!tool.isMine && <Button onClick={onRequest}>Request to borrow</Button>}
        {isAdmin && (
          <ConfirmButton
            confirmLabel="Remove for everyone?"
            disabled={pending}
            onConfirm={() => void run(() => removeTool({ toolId: tool.id }))}
          >
            Remove
          </ConfirmButton>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function RequestDialog({
  tool,
  today,
  onClose,
}: {
  tool: Tool;
  today: string;
  onClose: () => void;
}) {
  const request = useMutation(api.loans.request);
  const { run, pending, error } = useAction();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  return (
    <Dialog title={`Borrow: ${tool.name}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => request({ toolId: tool.id, startDate, endDate }))) onClose();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">
            From
            <input
              type="date"
              required
              className="field mt-1"
              min={today}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                if (event.target.value > endDate) setEndDate(event.target.value);
              }}
            />
          </label>
          <label className="text-sm font-medium">
            Return by
            <input
              type="date"
              required
              className="field mt-1"
              min={startDate}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
        </div>
        <p className="text-sm text-muted">
          Up to {LIMITS.loanDays} days. {tool.lender.name} will be notified and can approve or
          decline.
        </p>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
