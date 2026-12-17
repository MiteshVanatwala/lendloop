"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/constants";
import { addDays, daysBetween, isIsoDate, rangesOverlap } from "@/convex/lib/dates";
import { formatDay } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { Button, Dialog, ErrorText } from "./ui";

type Tool = FunctionReturnType<typeof api.tools.browse>["page"][number];
type Range = { startDate: string; endDate: string };

const CALENDAR_DAYS = 35;
/** 0 is Monday. */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const isTaken = (range: Range, taken: Range[]) => taken.some((t) => rangesOverlap(range, t));

function firstFreeDay(from: string, taken: Range[]): string {
  let day = from;
  while (isTaken({ startDate: day, endDate: day }, taken)) day = addDays(day, 1);
  return day;
}

function nextWeekend(today: string): Range {
  const day = weekday(today);
  const startDate = day === 6 ? addDays(today, 6) : addDays(today, 5 - day);
  return { startDate, endDate: addDays(startDate, 1) };
}

export function RequestDialog({
  tool,
  today,
  onClose,
}: {
  tool: Tool;
  today: string;
  onClose: () => void;
}) {
  const request = useMutation(api.loans.request);
  const taken = useQuery(api.tools.takenDates, { toolId: tool.id, today });
  const { run, pending, error } = useAction();
  const [picked, setPicked] = useState<Range | null>(null);

  const suggested = firstFreeDay(today, taken ?? []);
  const range = picked ?? { startDate: suggested, endDate: suggested };
  const complete = isIsoDate(range.startDate) && isIsoDate(range.endDate);
  const clash = complete && isTaken(range, taken ?? []);
  const length = complete ? daysBetween(range.startDate, range.endDate) + 1 : 0;

  const shortcuts: { label: string; range: Range }[] = [
    { label: "1 day", range: { startDate: range.startDate, endDate: range.startDate } },
    { label: "Weekend", range: nextWeekend(today) },
    {
      label: "1 week",
      range: {
        startDate: range.startDate,
        endDate: complete ? addDays(range.startDate, 6) : range.endDate,
      },
    },
  ];

  return (
    <Dialog title={`Borrow ${tool.name}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const sent = await run(
            () => request({ toolId: tool.id, ...range }),
            `Request sent to ${tool.lender.name}.`,
          );
          if (sent) onClose();
        }}
      >
        <p className="max-h-24 overflow-y-auto text-sm break-words text-muted">{tool.description}</p>
        <div className="flex flex-wrap gap-2">
          {shortcuts.map((shortcut) => (
            <Button
              key={shortcut.label}
              variant="secondary"
              disabled={!complete}
              onClick={() => setPicked(shortcut.range)}
            >
              {shortcut.label}
            </Button>
          ))}
        </div>

        <Calendar today={today} range={range} taken={taken ?? []} onPick={setPicked} />

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">
            From
            <input
              type="date"
              required
              className="field mt-1"
              min={today}
              value={range.startDate}
              onChange={(event) => {
                const startDate = event.target.value;
                const endDate = startDate > range.endDate ? startDate : range.endDate;
                setPicked({ startDate, endDate });
              }}
            />
          </label>
          <label className="text-sm font-medium">
            Return by
            <input
              type="date"
              required
              className="field mt-1"
              min={range.startDate}
              value={range.endDate}
              onChange={(event) => setPicked({ ...range, endDate: event.target.value })}
            />
          </label>
        </div>

        {taken && taken.length > 0 && (
          <p className="text-sm text-muted">
            Already taken:{" "}
            {taken.map((t) => `${formatDay(t.startDate)} to ${formatDay(t.endDate)}`).join(", ")}
          </p>
        )}
        <ErrorText>
          {clash ? "Those dates include days when the tool is already taken." : error}
        </ErrorText>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {length > 0 && `${length} ${length === 1 ? "day" : "days"}`} (up to {LIMITS.loanDays})
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || clash || !taken}>
              {pending ? "Sending…" : "Send request"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Five weeks at a glance. A first click starts a range and a second click ends it.
 * It is out of the tab order because the two date fields do the same by keyboard.
 */
function Calendar({
  today,
  range,
  taken,
  onPick,
}: {
  today: string;
  range: Range;
  taken: Range[];
  onPick: (range: Range) => void;
}) {
  const firstDay = addDays(today, -weekday(today));
  const days = Array.from({ length: CALENDAR_DAYS }, (_, i) => addDays(firstDay, i));

  function pick(day: string) {
    const extending = range.startDate === range.endDate && day > range.startDate;
    onPick(extending ? { startDate: range.startDate, endDate: day } : { startDate: day, endDate: day });
  }

  return (
    <div aria-hidden="true" className="grid grid-cols-7 gap-y-1 text-center text-sm">
      {["M", "T", "W", "T", "F", "S", "S"].map((name, i) => (
        <span key={i} className="pb-1 text-xs text-muted">
          {name}
        </span>
      ))}
      {days.map((day) => {
        const unavailable = isTaken({ startDate: day, endDate: day }, taken);
        const selected = day >= range.startDate && day <= range.endDate;
        const dayOfMonth = Number(day.slice(8));
        return (
          <button
            key={day}
            type="button"
            tabIndex={-1}
            disabled={day < today || unavailable}
            title={unavailable ? "Already taken" : undefined}
            onClick={() => pick(day)}
            className={`flex h-10 flex-col items-center justify-center leading-none ${
              unavailable
                ? "hatched text-muted line-through"
                : selected
                  ? "bg-tool font-semibold text-ink"
                  : day < today
                    ? "text-muted/50"
                    : "rounded-md hover:bg-brand-soft"
            }`}
          >
            {dayOfMonth}
            {(dayOfMonth === 1 || day === today) && (
              <span className="mt-0.5 text-[0.625rem] font-normal">
                {day === today ? "today" : formatDay(day).split(" ")[0]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
