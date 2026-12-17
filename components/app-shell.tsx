"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { ToastProvider } from "@/components/toast";
import { Button, Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useAction } from "@/lib/use-action";

const LINKS = [
  { href: "/tools", label: "Browse" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  // Hiding the link is a convenience. The admin functions check the role themselves.
  const links = me?.role === "admin" ? [...LINKS, { href: "/admin", label: "Admin" }] : LINKS;

  const waiting = useWaitingCount(Boolean(me));

  return (
    <ToastProvider>
      <header className="wall">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex items-center justify-between py-4">
            <Logo />
            <UserButton />
          </div>
          <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <ul className="flex gap-5 sm:gap-7">
              {links.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={pathname === href ? "page" : undefined}
                    className="flex items-center gap-1.5 border-b-3 border-transparent pt-2 pb-3 text-sm font-medium whitespace-nowrap text-wall-muted -outline-offset-2 hover:text-white aria-[current=page]:border-tool aria-[current=page]:text-white"
                  >
                    <span>
                      {label}
                      {href === "/incoming" && (
                        <span className="sr-only sm:not-sr-only"> requests</span>
                      )}
                    </span>
                    {href === "/incoming" && waiting > 0 && (
                      <span className="rounded-full bg-tool px-1.5 text-xs leading-5 font-semibold text-ink">
                        {waiting}
                        <span className="sr-only"> waiting for your answer</span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <ProfileGate ready={Boolean(me)}>{children}</ProfileGate>
      </main>
    </ToastProvider>
  );
}

function useWaitingCount(ready: boolean): number {
  const incoming = useQuery(api.loans.incoming, ready ? {} : "skip");
  return incoming?.filter((loan) => loan.status === "pending").length ?? 0;
}

/** Holds the page back until Convex accepts the token and the profile row exists. */
function ProfileGate({ ready, children }: { ready: boolean; children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureProfile = useMutation(api.users.ensure);
  const { run, error } = useAction();

  useEffect(() => {
    if (isAuthenticated) void run(() => ensureProfile({}));
    // Once per sign-in. `run` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, ensureProfile]);

  if (ready) return children;
  if (error) {
    return (
      <div role="alert" className="py-12 text-center">
        <p className="text-red-700">{error}</p>
        <Button className="mt-4" onClick={() => void run(() => ensureProfile({}))}>
          Try again
        </Button>
      </div>
    );
  }
  if (!isLoading && !isAuthenticated) {
    return (
      <p role="alert" className="py-12 text-center text-red-700">
        You’re signed in, but Convex didn’t accept the session. Check the Clerk integration and
        CLERK_JWT_ISSUER_DOMAIN (see the README).
      </p>
    );
  }
  return <Loading />;
}
