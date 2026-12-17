"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { buttonClass, type Variant } from "./button-class";
import { ToolDrawing } from "./tool-drawing";

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />;
}

/** Asks for a second click before doing something that can't be undone. */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  disabled,
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <Button
      variant="danger"
      disabled={disabled}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) onConfirm();
        setAsking(!asking);
      }}
    >
      {asking ? confirmLabel : children}
    </Button>
  );
}

const TONES = {
  neutral: "bg-neutral-200 text-neutral-800",
  green: "bg-brand-soft text-brand-dark",
  amber: "bg-amber-100 text-amber-900",
  red: "bg-red-100 text-red-800",
};

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {action}
    </div>
  );
}

/** An empty hook on the wall, with the next thing to do. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
      <ToolDrawing category="hand tools" away className="size-16 text-muted" />
      <p className="mt-4 text-muted">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Gray shapes where the content will be, so the page doesn't jump when it arrives. */
export function Loading({ shape = "rows" }: { shape?: "rows" | "cards" }) {
  const cards = shape === "cards";
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <div className={cards ? "grid gap-5 sm:grid-cols-2 lg:grid-cols-3" : "space-y-4"}>
        {Array.from({ length: cards ? 6 : 3 }, (_, i) => (
          <div
            key={i}
            className={`rounded-xl bg-line/60 motion-safe:animate-pulse ${cards ? "h-80" : "h-32"}`}
          />
        ))}
      </div>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm text-red-700">
      {children}
    </p>
  ) : null;
}

/** Native <dialog>: focus trapping, Escape and the backdrop come from the browser. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-white p-6 text-ink shadow-xl backdrop:bg-black/40"
    >
      <h2 className="mb-5 text-lg font-semibold">{title}</h2>
      {children}
    </dialog>
  );
}
