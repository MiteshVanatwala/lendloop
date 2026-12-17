"use client";

import { ConvexError } from "convex/values";
import { useState } from "react";
import { useToast } from "@/components/toast";

function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const message = (error.data as { message?: unknown } | null)?.message;
    if (typeof message === "string") return message;
  }
  return "Something went wrong. Please try again.";
}

/** Runs a mutation, tracks its pending and error state, and confirms success. */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      await action();
      if (success) toast(success);
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setPending(false);
    }
  }
  return { run, pending, error };
}
