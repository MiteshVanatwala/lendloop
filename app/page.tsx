import { Show, SignInButton } from "@clerk/nextjs";
import { fetchQuery } from "convex/nextjs";
import Link from "next/link";
import { connection } from "next/server";
import { buttonClass } from "@/components/button-class";
import { Logo } from "@/components/logo";
import { api } from "@/convex/_generated/api";
import { utcToday } from "@/convex/lib/dates";

export default async function HomePage() {
  await connection(); // render per request, so the list is current
  const tools = await fetchQuery(api.tools.publicList, { today: utcToday() });

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <Logo />
      <section className="py-16 sm:py-24">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          Borrow what you need. Lend what you don’t.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          LendLoop is a shared tool shed for your neighborhood.
        </p>
        <div className="mt-8">
          <Show when="signed-out">
            <SignInButton mode="modal" forceRedirectUrl="/tools" signUpForceRedirectUrl="/tools">
              <button className={buttonClass("primary", "lg")}>Sign in to lend or borrow</button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <Link href="/tools" className={buttonClass("primary", "lg")}>
              Browse tools
            </Link>
          </Show>
        </div>
      </section>

      <section aria-labelledby="available" className="border-t border-line py-10">
        <h2 id="available" className="text-xl font-semibold">
          Available right now
        </h2>
        {tools.length === 0 ? (
          <p className="mt-4 text-muted">Nothing is listed yet. Yours could be the first.</p>
        ) : (
          <ul className="mt-5 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool, index) => (
              <li
                key={index}
                className="flex items-baseline justify-between gap-4 border-b border-line py-3"
              >
                <span className="min-w-0 font-medium break-words">{tool.name}</span>
                <span className="shrink-0 text-sm text-muted">{tool.category}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
