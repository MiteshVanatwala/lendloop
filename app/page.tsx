import { Show, SignInButton } from "@clerk/nextjs";
import { fetchQuery } from "convex/nextjs";
import Link from "next/link";
import { connection } from "next/server";
import { buttonClass } from "@/components/button-class";
import { Logo } from "@/components/logo";
import { ToolDrawing } from "@/components/tool-drawing";
import { api } from "@/convex/_generated/api";
import { CATEGORIES } from "@/convex/lib/constants";
import { utcToday } from "@/convex/lib/dates";

const ON_THE_WALL = 9;

const STEPS = [
  {
    title: "Hang up what you can spare",
    text: "List a tool with its condition and a short note. You decide who borrows it.",
  },
  {
    title: "Ask for the days you need",
    text: "Pick your dates. The owner gets an email and approves or declines.",
  },
  {
    title: "Bring it back",
    text: "If a loan runs late, LendLoop sends the reminder, so neighbors don’t have to.",
  },
];

export default async function HomePage() {
  await connection(); // render per request, so the list is current
  const tools = await fetchQuery(api.tools.publicList, { today: utcToday() });
  const onTheWall = tools.slice(0, ON_THE_WALL);
  const more = tools.slice(ON_THE_WALL);

  return (
    <main>
      <div className="wall">
        <div className="mx-auto max-w-6xl px-4 pt-5 pb-14 sm:px-6 lg:pb-20">
          <Logo />
          <div className="mt-12 grid gap-12 lg:mt-16 lg:grid-cols-[5fr_6fr] lg:items-center">
            <section>
              <h1 className="text-5xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
                <span className="block text-balance">Borrow what you need.</span>{" "}
                <span className="block text-balance text-tool">Lend what you don’t.</span>
              </h1>
              <p className="mt-5 max-w-md text-lg text-wall-muted">
                LendLoop is a shared tool wall for your neighborhood.
              </p>
              <div className="mt-8">
                <Show when="signed-out">
                  <SignInButton
                    mode="modal"
                    forceRedirectUrl="/tools"
                    signUpForceRedirectUrl="/tools"
                  >
                    <button className={buttonClass("accent", "lg")}>
                      Sign in to lend or borrow
                    </button>
                  </SignInButton>
                </Show>
                <Show when="signed-in">
                  <Link href="/tools" className={buttonClass("accent", "lg")}>
                    Browse tools
                  </Link>
                </Show>
              </div>
            </section>

            <section aria-labelledby="available">
              <h2 id="available" className="mb-6 text-sm font-medium text-wall-muted">
                Available right now
              </h2>
              {tools.length === 0 ? (
                <>
                  <div className="grid grid-cols-4 gap-6 text-wall-muted">
                    {CATEGORIES.map((category) => (
                      <ToolDrawing key={category} category={category} away className="w-full" />
                    ))}
                  </div>
                  <p className="mt-6">The wall is empty. Yours could be the first tool on it.</p>
                </>
              ) : (
                <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
                  {onTheWall.map((tool, index) => (
                    <li key={index} className="group flex flex-col items-center text-center">
                      <ToolDrawing category={tool.category} className="hang size-20 text-tool" />
                      <span className="label-tape mt-3">{tool.name}</span>
                      <span className="mt-1.5 text-xs text-wall-muted">{tool.category}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {more.length > 0 && (
          <section aria-labelledby="more" className="pt-14">
            <h2 id="more" className="text-xl font-semibold">
              Also available
            </h2>
            <ul className="mt-4 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((tool, index) => (
                <li
                  key={index}
                  className="flex items-baseline justify-between gap-4 border-b border-line py-3"
                >
                  <span className="min-w-0 font-medium break-words">{tool.name}</span>
                  <span className="shrink-0 text-sm text-muted">{tool.category}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="how" className="py-14 lg:py-20">
          <h2 id="how" className="text-2xl font-bold tracking-tight">
            How it works
          </h2>
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t-4 border-tool pt-4">
                <h3 className="text-lg font-semibold">
                  {index + 1}. {step.title}
                </h3>
                <p className="mt-2 text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
