import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { MAX_ATTEMPTS } from "../convex/automationDispatch";
import { sign } from "../convex/lib/signing";
import {
  callSigned,
  CONVEX_SECRET,
  listTool,
  N8N_SECRET,
  overdueLoan,
  requestTool,
  setup,
  signIn,
  today,
  type T,
  type User,
} from "./helpers";

let t: T, owner: User, borrower: User;
const webhook = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubEnv("CONVEX_AUTOMATION_SECRET", CONVEX_SECRET);
  vi.stubEnv("N8N_WEBHOOK_SECRET", N8N_SECRET);
  vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop-events");
  webhook.mockReset().mockImplementation(async () => new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", webhook);
  vi.spyOn(console, "error").mockImplementation(() => {});
  t = setup();
  owner = await signIn(t, "Olive");
  borrower = await signIn(t, "Ben");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const runScheduled = () => t.finishAllScheduledFunctions(vi.runAllTimers);
const events = () => t.run((ctx) => ctx.db.query("automationEvents").collect());

async function claimReminder(loanId: string, claimant: string) {
  const response = await callSigned(t, "POST", "/automation/reminders/claim", {
    loanId,
    reminderDate: today(),
    claimant,
  });
  return await response.json();
}
async function report(eventId: string, claimant: string, outcome: "delivered" | "failed") {
  const response = await callSigned(t, "POST", "/automation/events/result", {
    eventId,
    claimant,
    outcome,
  });
  return await response.json();
}

describe("Convex to n8n", () => {
  test("sends a signed event without personal data", async () => {
    await requestTool(borrower, await listTool(t, owner));
    await runScheduled();

    expect(webhook).toHaveBeenCalledTimes(1);
    const init = webhook.mock.calls[0]![1];
    const body = init.body as string;
    expect(new Headers(init.headers).get("X-LendLoop-Signature")).toBe(
      await sign(N8N_SECRET, body),
    );
    expect(Object.keys(JSON.parse(body)).sort()).toEqual(["eventId", "timestamp", "type"]);
    expect((await events())[0]).toMatchObject({ status: "dispatched", attempts: 1 });
  });

  test("notifies the right person about each status change", async () => {
    const loanId = await requestTool(borrower, await listTool(t, owner));
    await owner.mutation(api.loans.approve, { loanId });
    await owner.mutation(api.loans.markReturned, { loanId });
    expect((await events()).map((e) => [e.type, e.recipientId])).toEqual([
      ["request.created", owner.userId],
      ["request.approved", borrower.userId],
      ["loan.returned", borrower.userId],
    ]);
  });

  test("retries while n8n is down, then shows the failure to admins", async () => {
    webhook.mockRejectedValue(new TypeError("connection refused"));
    await requestTool(borrower, await listTool(t, owner));
    await runScheduled();

    expect(webhook).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect((await events())[0]).toMatchObject({
      status: "failed",
      lastError: "webhook_unreachable",
    });
    const admin = await signIn(t, "Ava", "admin");
    const failures = await admin.query(api.admin.automationFailures, {});
    expect(failures.notifications).toHaveLength(1);
  });

  test("recovers when n8n comes back", async () => {
    webhook.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await requestTool(borrower, await listTool(t, owner));
    await runScheduled();
    expect((await events())[0]).toMatchObject({ status: "dispatched", attempts: 2 });
  });

  test("does not retry a rejected signature", async () => {
    webhook.mockResolvedValue(new Response(null, { status: 401 }));
    await requestTool(borrower, await listTool(t, owner));
    await runScheduled();
    expect(webhook).toHaveBeenCalledTimes(1);
    expect((await events())[0]).toMatchObject({ status: "failed", lastError: "webhook_http_401" });
  });

  test("the sweeper resends an event that n8n accepted but never finished", async () => {
    await requestTool(borrower, await listTool(t, owner));
    await runScheduled();
    vi.setSystemTime(Date.now() + 16 * 60_000);
    await t.mutation(internal.automationDispatch.sweepStale, {});
    await runScheduled();
    expect(webhook).toHaveBeenCalledTimes(2);
  });
});

describe("signature checks on the Convex endpoints", () => {
  const path = "/automation/overdue";

  test("accepts a valid signature", async () => {
    expect((await callSigned(t, "GET", path)).status).toBe(200);
  });

  test("rejects missing, wrong, stale and future signatures", async () => {
    const now = Math.floor(Date.now() / 1000);
    const responses = [
      await t.fetch(path, { method: "GET" }),
      await callSigned(t, "GET", path, undefined, { secret: "wrong" }),
      await callSigned(t, "GET", path, undefined, { secret: N8N_SECRET }),
      await callSigned(t, "GET", path, undefined, { timestamp: String(now - 301) }),
      await callSigned(t, "GET", path, undefined, { timestamp: String(now + 301) }),
    ];
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  });

  test("rejects a changed body and a signature made for another endpoint", async () => {
    const payload = { eventId: "a", claimant: "1", outcome: "delivered" };
    const result = "/automation/events/result";
    const tampered = await callSigned(t, "POST", result, payload, {
      sentBody: JSON.stringify({ ...payload, eventId: "b" }),
    });
    const moved = await callSigned(t, "POST", result, payload, {
      signedPath: "/automation/events/claim",
    });
    expect([tampered.status, moved.status]).toEqual([401, 401]);
  });

  test("refuses everything when the secret is not configured", async () => {
    vi.stubEnv("CONVEX_AUTOMATION_SECRET", "");
    expect((await callSigned(t, "GET", path)).status).toBe(503);
  });

  test("answers bad input with a 4xx, not a crash", async () => {
    const claim = "/automation/events/claim";
    expect((await callSigned(t, "POST", claim, null)).status).toBe(400);
    expect((await callSigned(t, "POST", claim, { eventId: 5 })).status).toBe(400);
    const unknown = { eventId: "nope", claimant: "1" };
    expect((await callSigned(t, "POST", claim, unknown)).status).toBe(404);
  });
});

describe("overdue reminders", () => {
  test("the overdue list has ids only, and skips loans that are not overdue", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const toolId = await listTool(t, owner);
    const current = await requestTool(borrower, toolId);
    await owner.mutation(api.loans.approve, { loanId: current });

    const response = await callSigned(t, "GET", "/automation/overdue");
    expect(await response.json()).toEqual({
      loans: [{ loanId, reminderDate: today() }],
      hasMore: false,
    });
  });

  test("a claim releases only the fields the email needs", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const claim = await claimReminder(loanId, "run-1");
    expect(claim).toMatchObject({ claimed: true, notification: { daysOverdue: 2 } });
    expect(Object.keys(claim.notification).sort()).toEqual([
      "daysOverdue",
      "endDate",
      "eventId",
      "recipient",
      "startDate",
      "toolName",
      "type",
    ]);
    expect(claim.notification.recipient).toEqual({ name: "Ben", email: "ben@example.test" });
  });

  test("two runs on the same day produce one record and one reminder", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const first = await claimReminder(loanId, "run-1");
    expect(await claimReminder(loanId, "run-2")).toEqual({
      claimed: false,
      reason: "already_handled",
    });
    const eventId = first.notification.eventId;
    expect(await report(eventId, "run-1", "delivered")).toEqual({ applied: true });
    expect(await report(eventId, "run-1", "delivered")).toEqual({ applied: false });
    expect(await claimReminder(loanId, "run-3")).toMatchObject({ claimed: false });

    const reminders = (await events()).filter((e) => e.type === "reminder.overdue");
    expect(reminders).toHaveLength(1);
    const overdue = await callSigned(t, "GET", "/automation/overdue");
    expect((await overdue.json()).loans).toEqual([]);
  });

  test("the same run can repeat its claim after a lost response", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    await claimReminder(loanId, "run-1");
    expect(await claimReminder(loanId, "run-1")).toMatchObject({ claimed: true });
  });

  test("another run can take over once a crashed run's lease expires", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    await claimReminder(loanId, "run-1");
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect(await claimReminder(loanId, "run-2")).toMatchObject({ claimed: true });
  });

  test("a failed reminder can be sent again the same day", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const { notification } = await claimReminder(loanId, "run-1");
    await report(notification.eventId, "run-1", "failed");
    expect(await claimReminder(loanId, "run-2")).toMatchObject({ claimed: true });
  });

  test("a late failure report cannot undo a delivery", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const { notification } = await claimReminder(loanId, "run-1");
    await report(notification.eventId, "run-1", "delivered");
    expect(await report(notification.eventId, "run-1", "failed")).toEqual({ applied: false });
  });

  test("no reminder goes out once the tool is back", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    await owner.mutation(api.loans.markReturned, { loanId });
    expect(await claimReminder(loanId, "run-1")).toEqual({
      claimed: false,
      reason: "not_overdue",
    });
  });

  test("the reminder shows up in the loan's activity", async () => {
    const loanId = await overdueLoan(t, owner, borrower);
    const { notification } = await claimReminder(loanId, "run-1");
    await report(notification.eventId, "run-1", "delivered");
    const [loan] = await borrower.query(api.loans.myRequests, {});
    expect(loan!.activity[0]).toMatchObject({ type: "reminder.overdue", status: "delivered" });
  });
});

test("a failed n8n run is recorded once and shown to admins", async () => {
  const failure = { executionId: "42", workflowName: "Reminders", failedNode: "Send email" };
  const path = "/automation/workflow-failures";
  await callSigned(t, "POST", path, failure);
  await callSigned(t, "POST", path, failure);
  const admin = await signIn(t, "Ava", "admin");
  const { workflows } = await admin.query(api.admin.automationFailures, {});
  expect(workflows).toHaveLength(1);
  expect(workflows[0]).toMatchObject(failure);
});
