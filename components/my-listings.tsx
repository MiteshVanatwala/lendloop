"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  CATEGORIES,
  CONDITIONS,
  LIMITS,
  type Category,
  type Condition,
} from "@/convex/lib/constants";
import { useToday } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { AvailabilityBadge } from "./availability-badge";
import { Button, ConfirmButton, Dialog, Empty, ErrorText, Loading, PageHeader } from "./ui";

type Listing = FunctionReturnType<typeof api.tools.mine>[number];

export function MyListings() {
  const tools = useQuery(api.tools.mine, { today: useToday() });
  const [editing, setEditing] = useState<Listing | "new" | null>(null);

  return (
    <>
      <PageHeader
        title="My listings"
        action={<Button onClick={() => setEditing("new")}>List a tool</Button>}
      />
      {!tools ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>You haven’t listed anything yet.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white">
          {tools.map((tool) => (
            <ListingRow key={tool.id} tool={tool} onEdit={() => setEditing(tool)} />
          ))}
        </ul>
      )}
      {editing && (
        <ToolDialog tool={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function ListingRow({ tool, onEdit }: { tool: Listing; onEdit: () => void }) {
  const remove = useMutation(api.tools.remove);
  const { run, pending, error } = useAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold break-words">{tool.name}</h2>
          <AvailabilityBadge value={tool.availability} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {tool.category} · {tool.condition}
        </p>
        <p className="mt-1 text-sm break-words">{tool.description}</p>
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onEdit}>
          Edit
        </Button>
        <ConfirmButton
          confirmLabel="Delete listing?"
          disabled={pending}
          onConfirm={() => void run(() => remove({ toolId: tool.id }))}
        >
          Delete
        </ConfirmButton>
      </div>
    </li>
  );
}

function ToolDialog({ tool, onClose }: { tool: Listing | null; onClose: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { run, pending, error } = useAction();

  return (
    <Dialog title={tool ? "Edit listing" : "List a tool"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const fields = {
            name: String(form.get("name")),
            category: form.get("category") as Category,
            condition: form.get("condition") as Condition,
            description: String(form.get("description")),
          };
          const saved = await run(() =>
            tool ? update({ toolId: tool.id, ...fields }) : create(fields),
          );
          if (saved) onClose();
        }}
      >
        <label className="block text-sm font-medium">
          Name
          <input
            name="name"
            required
            maxLength={LIMITS.toolName}
            defaultValue={tool?.name}
            className="field mt-1"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">
            Category
            <select name="category" defaultValue={tool?.category} className="field mt-1">
              {CATEGORIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Condition
            <select name="condition" defaultValue={tool?.condition ?? "good"} className="field mt-1">
              {CONDITIONS.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium">
          Short description
          <textarea
            name="description"
            required
            rows={3}
            maxLength={LIMITS.toolDescription}
            defaultValue={tool?.description}
            className="field mt-1"
          />
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
