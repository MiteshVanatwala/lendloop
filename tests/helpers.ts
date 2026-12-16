/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { addDays, utcToday } from "../convex/lib/dates";
import { canonicalRequest, sign } from "../convex/lib/signing";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

export const CONVEX_SECRET = "test-secret-n8n-to-convex";
export const N8N_SECRET = "test-secret-convex-to-n8n";

export function setup() {
  return convexTest(schema, modules);
}
export type T = ReturnType<typeof setup>;

export async function signIn(t: T, name: string, role: "user" | "admin" = "user") {
  const subject = name.toLowerCase();
  const as = t.withIdentity({
    subject,
    issuer: "https://clerk.test",
    givenName: name,
    email: `${subject}@example.test`,
    emailVerified: true,
  });
  await as.mutation(api.users.ensure, {});
  const me = await as.query(api.users.me, {});
  if (role === "admin") await t.run((ctx) => ctx.db.patch(me!.id, { role }));
  return Object.assign(as, { userId: me!.id });
}
export type User = Awaited<ReturnType<typeof signIn>>;

export const DRILL = {
  name: "Cordless drill",
  category: "power tools",
  condition: "good",
  description: "18V with two batteries.",
} as const;

export const today = () => utcToday();
export const inDays = (n: number) => addDays(utcToday(), n);

export async function listTool(t: T, owner: User, overrides: Partial<typeof DRILL> = {}) {
  await owner.mutation(api.tools.create, { ...DRILL, ...overrides });
  const tools = await owner.query(api.tools.mine, { today: today() });
  return tools[0]!.id;
}

export async function requestTool(
  borrower: User,
  toolId: Id<"tools">,
  startDate = today(),
  endDate = inDays(3),
) {
  await borrower.mutation(api.loans.request, { toolId, startDate, endDate });
  const loans = await borrower.query(api.loans.myRequests, {});
  return loans[0]!.id;
}

/** An approved loan whose return date was `daysOverdue` days ago. */
export async function overdueLoan(t: T, owner: User, borrower: User, daysOverdue = 2) {
  const toolId = await listTool(t, owner);
  const loanId = await requestTool(borrower, toolId);
  await owner.mutation(api.loans.approve, { loanId });
  await t.run((ctx) =>
    ctx.db.patch(loanId, { startDate: inDays(-10), endDate: inDays(-daysOverdue) }),
  );
  return loanId;
}

export async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ConvexError);
  let data = (error as ConvexError<{ code: string } | string>).data;
  if (typeof data === "string") data = JSON.parse(data) as { code: string };
  expect(data).toMatchObject({ code });
}

/** Calls an endpoint the way n8n does. Override any part to simulate an attack. */
export async function callSigned(
  t: T,
  method: "GET" | "POST",
  path: string,
  payload?: unknown,
  overrides: { secret?: string; timestamp?: string; signedPath?: string; sentBody?: string } = {},
) {
  const body = payload === undefined ? "" : JSON.stringify(payload);
  const timestamp = overrides.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature = await sign(
    overrides.secret ?? CONVEX_SECRET,
    canonicalRequest({ timestamp, method, path: overrides.signedPath ?? path, body }),
  );
  return await t.fetch(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-LendLoop-Timestamp": timestamp,
      "X-LendLoop-Signature": signature,
    },
    ...(method === "POST" && { body: overrides.sentBody ?? body }),
  });
}
