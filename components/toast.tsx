"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const ToastContext = createContext<(message: string) => void>(() => {});

export const useToast = () => useContext(ToastContext);

/** One short confirmation at a time, also announced to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={(message) => setToast({ message })}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-6 z-10 flex justify-center"
      >
        {toast && (
          <p className="rounded-md bg-ink px-4 py-3 text-sm font-medium text-white shadow-lg">
            {toast.message}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  );
}
