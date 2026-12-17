"use client";

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, type Category } from "@/convex/lib/constants";
import { useToday } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { AvailabilityBadge } from "./availability-badge";
import { buttonClass } from "./button-class";
import { RequestDialog } from "./request-dialog";
import { ToolDrawing } from "./tool-drawing";
import { Badge, Button, ConfirmButton, Empty, ErrorText, Loading, PageHeader } from "./ui";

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
      <PageHeader title="Browse tools" />
      <div
        role="group"
        aria-label="Filter by category"
        className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        <CategoryButton selected={category === ""} onClick={() => setCategory("")}>
          All
        </CategoryButton>
        {CATEGORIES.map((name) => (
          <CategoryButton
            key={name}
            selected={category === name}
            onClick={() => setCategory(name)}
          >
            <ToolDrawing category={name} className="size-5" />
            {name}
          </CategoryButton>
        ))}
      </div>

      {status === "LoadingFirstPage" ? (
        <Loading shape="cards" />
      ) : results.length === 0 ? (
        <Empty
          action={
            <Link href="/listings" className={buttonClass("primary")}>
              List a tool
            </Link>
          }
        >
          {category ? `No one has listed anything under ${category} yet.` : "The wall is empty."}
        </Empty>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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

function CategoryButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${
        selected ? "border-wall bg-wall text-white" : "border-line bg-white hover:border-muted"
      }`}
    >
      {children}
    </button>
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
  const away = tool.availability.state === "on_loan";
  return (
    <li className="group flex flex-col overflow-hidden rounded-xl border border-line bg-white">
      <div className="wall relative flex h-40 items-center justify-center">
        <ToolDrawing
          category={tool.category}
          away={away}
          className={`size-24 ${away ? "text-wall-muted" : "hang text-tool"}`}
        />
        <span className="absolute top-3 right-3">
          <AvailabilityBadge value={tool.availability} />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h2 className="text-lg font-semibold break-words">{tool.name}</h2>
        <p className="text-sm text-muted">
          {tool.category}, {tool.condition}
        </p>
        {/* Shown in full in the request dialog. */}
        <p className="mt-2 line-clamp-3 text-sm break-words">{tool.description}</p>
        <p className="mt-3 mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          {tool.isMine ? "Your listing" : `Lent by ${tool.lender.name}`}
          {tool.lender.trusted && <Badge tone="green">✓ Trusted Lender</Badge>}
        </p>
        <div className="mt-auto flex flex-wrap gap-2">
          {!tool.isMine && (
            <Button variant={away ? "secondary" : "primary"} onClick={onRequest}>
              {away ? "Request later dates" : "Request to borrow"}
            </Button>
          )}
          {isAdmin && (
            <ConfirmButton
              confirmLabel="Remove for everyone?"
              disabled={pending}
              onConfirm={() =>
                void run(() => removeTool({ toolId: tool.id }), `${tool.name} removed.`)
              }
            >
              Remove
            </ConfirmButton>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </li>
  );
}
