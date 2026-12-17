import { beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import {
  DRILL,
  expectError,
  inDays,
  listTool,
  requestTool,
  setup,
  signIn,
  today,
  type T,
  type User,
} from "./helpers";

let t: T, owner: User, borrower: User, stranger: User, admin: User;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] }); // hold scheduled dispatches
  t = setup();
  owner = await signIn(t, "Olive");
  borrower = await signIn(t, "Ben");
  stranger = await signIn(t, "Sam");
  admin = await signIn(t, "Ava", "admin");
});

const allLoans = () => t.run((ctx) => ctx.db.query("loans").collect());
const page = { numItems: 20, cursor: null };

describe("signed out", () => {
  test("the public list exposes name and category only", async () => {
    await listTool(t, owner);
    const list = await t.query(api.tools.publicList, { today: today() });
    expect(list).toEqual([{ name: DRILL.name, category: DRILL.category }]);
  });

  test("the public list leaves out tools that are on loan or removed", async () => {
    const toolId = await listTool(t, owner);
    const loanId = await requestTool(borrower, toolId);
    await owner.mutation(api.loans.approve, { loanId });
    expect(await t.query(api.tools.publicList, { today: today() })).toEqual([]);
    await owner.mutation(api.loans.markReturned, { loanId });
    expect(await t.query(api.tools.publicList, { today: today() })).toHaveLength(1);
    await owner.mutation(api.tools.remove, { toolId });
    expect(await t.query(api.tools.publicList, { today: today() })).toEqual([]);
  });

  test("every other function is refused", async () => {
    const toolId = await listTool(t, owner);
    const loanId = await requestTool(borrower, toolId);
    const userId = owner.userId;
    const args = { startDate: today(), endDate: today() };
    const calls = [
      () => t.query(api.tools.browse, { today: today(), paginationOpts: page }),
      () => t.query(api.tools.mine, { today: today() }),
      () => t.query(api.tools.takenDates, { toolId, today: today() }),
      () => t.mutation(api.tools.create, DRILL),
      () => t.mutation(api.tools.update, { toolId, ...DRILL }),
      () => t.mutation(api.tools.remove, { toolId }),
      () => t.mutation(api.loans.request, { toolId, ...args }),
      () => t.mutation(api.loans.approve, { loanId }),
      () => t.mutation(api.loans.decline, { loanId }),
      () => t.mutation(api.loans.cancel, { loanId }),
      () => t.mutation(api.loans.markReturned, { loanId }),
      () => t.query(api.loans.myRequests, {}),
      () => t.query(api.loans.incoming, {}),
      () => t.query(api.admin.loans, {}),
      () => t.query(api.admin.members, {}),
      () => t.query(api.admin.automationFailures, {}),
      () => t.mutation(api.admin.removeTool, { toolId }),
      () => t.mutation(api.admin.setTrustedLender, { userId, trusted: true }),
      () => t.mutation(api.users.ensure, {}),
    ];
    for (const call of calls) await expectError(call(), "UNAUTHENTICATED");
  });
});

describe("users", () => {
  test("cannot edit or delete someone else's listing", async () => {
    const toolId = await listTool(t, owner);
    await expectError(stranger.mutation(api.tools.update, { toolId, ...DRILL }), "FORBIDDEN");
    await expectError(stranger.mutation(api.tools.remove, { toolId }), "FORBIDDEN");
  });

  test("cannot use any admin function", async () => {
    const toolId = await listTool(t, owner);
    const userId = stranger.userId;
    for (const call of [
      () => stranger.query(api.admin.loans, {}),
      () => stranger.query(api.admin.members, {}),
      () => stranger.query(api.admin.automationFailures, {}),
      () => stranger.mutation(api.admin.removeTool, { toolId }),
      () => stranger.mutation(api.admin.setTrustedLender, { userId, trusted: true }),
    ]) {
      await expectError(call(), "FORBIDDEN");
    }
  });

  test("cannot decide on requests for tools they don't own, the borrower included", async () => {
    const loanId = await requestTool(borrower, await listTool(t, owner));
    for (const user of [stranger, borrower, admin]) {
      await expectError(user.mutation(api.loans.approve, { loanId }), "NOT_FOUND");
      await expectError(user.mutation(api.loans.decline, { loanId }), "NOT_FOUND");
    }
    await owner.mutation(api.loans.approve, { loanId });
    for (const user of [stranger, borrower, admin]) {
      await expectError(user.mutation(api.loans.markReturned, { loanId }), "NOT_FOUND");
    }
  });

  test("only the borrower can cancel a request", async () => {
    const loanId = await requestTool(borrower, await listTool(t, owner));
    await expectError(owner.mutation(api.loans.cancel, { loanId }), "NOT_FOUND");
    await borrower.mutation(api.loans.cancel, { loanId });
    expect((await allLoans())[0]!.status).toBe("cancelled");
  });

  test("see only their own requests and listings", async () => {
    await requestTool(borrower, await listTool(t, owner));
    expect(await stranger.query(api.loans.myRequests, {})).toEqual([]);
    expect(await stranger.query(api.loans.incoming, {})).toEqual([]);
    expect(await stranger.query(api.tools.mine, { today: today() })).toEqual([]);
    expect(await owner.query(api.loans.incoming, {})).toHaveLength(1);
  });

  test("see when a tool is taken, but not who has it", async () => {
    const toolId = await listTool(t, owner);
    const approved = await requestTool(borrower, toolId, inDays(1), inDays(3));
    await requestTool(stranger, toolId, inDays(10), inDays(12)); // pending, so not taken
    await owner.mutation(api.loans.approve, { loanId: approved });
    expect(await stranger.query(api.tools.takenDates, { toolId, today: today() })).toEqual([
      { startDate: inDays(1), endDate: inDays(3) },
    ]);

    await t.run((ctx) =>
      ctx.db.patch(approved, { startDate: inDays(-5), endDate: inDays(-2) }),
    );
    expect(await stranger.query(api.tools.takenDates, { toolId, today: today() })).toEqual([
      { startDate: inDays(-5), endDate: today() },
    ]);
  });

  test("never receive another member's email", async () => {
    await requestTool(borrower, await listTool(t, owner));
    const seen = JSON.stringify([
      await borrower.query(api.tools.browse, { today: today(), paginationOpts: page }),
      await borrower.query(api.loans.myRequests, {}),
      await owner.query(api.loans.incoming, {}),
    ]);
    expect(seen).not.toContain("@example.test");
  });

  test("keep their role and trust mark when their profile is refreshed", async () => {
    await admin.mutation(api.admin.setTrustedLender, { userId: admin.userId, trusted: true });
    await admin.mutation(api.users.ensure, {});
    const row = await t.run((ctx) => ctx.db.get(admin.userId));
    expect(row).toMatchObject({ role: "admin", trustedLender: true });
  });

  test("need a verified email", async () => {
    const unverified = t.withIdentity({ subject: "x", email: "x@x.test", emailVerified: false });
    await expectError(unverified.mutation(api.users.ensure, {}), "INVALID");
  });
});

describe("admins", () => {
  test("can remove any listing, which declines its open requests", async () => {
    const toolId = await listTool(t, owner);
    await requestTool(borrower, toolId);
    await admin.mutation(api.admin.removeTool, { toolId });
    expect(await owner.query(api.tools.mine, { today: today() })).toEqual([]);
    expect((await allLoans())[0]!.status).toBe("declined");
  });

  test("cannot edit someone else's listing", async () => {
    const toolId = await listTool(t, owner);
    await expectError(admin.mutation(api.tools.update, { toolId, ...DRILL }), "FORBIDDEN");
  });

  test("can view all loans and mark a trusted lender", async () => {
    await requestTool(borrower, await listTool(t, owner));
    expect(await admin.query(api.admin.loans, {})).toHaveLength(1);
    await admin.mutation(api.admin.setTrustedLender, { userId: owner.userId, trusted: true });
    const { page: tools } = await borrower.query(api.tools.browse, {
      today: today(),
      paginationOpts: page,
    });
    expect(tools[0]!.lender).toEqual({ name: "Olive", trusted: true });
  });
});

describe("loan rules", () => {
  test("overlapping dates cannot both be approved", async () => {
    const toolId = await listTool(t, owner);
    const first = await requestTool(borrower, toolId, inDays(1), inDays(5));
    const second = await requestTool(stranger, toolId, inDays(5), inDays(8));
    await owner.mutation(api.loans.approve, { loanId: first });
    await expectError(owner.mutation(api.loans.approve, { loanId: second }), "CONFLICT");
  });

  test("back-to-back dates can both be approved", async () => {
    const toolId = await listTool(t, owner);
    const first = await requestTool(borrower, toolId, inDays(1), inDays(5));
    const second = await requestTool(stranger, toolId, inDays(6), inDays(8));
    await owner.mutation(api.loans.approve, { loanId: first });
    await owner.mutation(api.loans.approve, { loanId: second });
  });

  test("an overdue tool cannot be lent again until it is back", async () => {
    const toolId = await listTool(t, owner);
    const loanId = await requestTool(borrower, toolId);
    await owner.mutation(api.loans.approve, { loanId });
    await t.run((ctx) => ctx.db.patch(loanId, { startDate: inDays(-5), endDate: inDays(-2) }));
    const range = { toolId, startDate: today(), endDate: inDays(1) };
    await expectError(stranger.mutation(api.loans.request, range), "CONFLICT");
    await owner.mutation(api.loans.markReturned, { loanId });
    await stranger.mutation(api.loans.request, range);
  });

  test.each([
    ["impossible day", "2026-02-31", "2026-03-02", "INVALID"],
    ["not a date", "soon", "later", "INVALID"],
    ["in the past", inDays(-3), today(), "INVALID"],
    ["ends before it starts", inDays(3), inDays(1), "INVALID"],
    ["too long", today(), inDays(61), "INVALID"],
    ["too far ahead", inDays(181), inDays(182), "INVALID"],
  ])("rejects dates: %s", async (_name, startDate, endDate, code) => {
    const toolId = await listTool(t, owner);
    await expectError(
      borrower.mutation(api.loans.request, { toolId, startDate, endDate }),
      code,
    );
  });

  test("owners cannot borrow their own tool", async () => {
    const toolId = await listTool(t, owner);
    await expectError(
      owner.mutation(api.loans.request, { toolId, startDate: today(), endDate: today() }),
      "INVALID",
    );
  });

  test("a second pending request for the same tool is refused", async () => {
    const toolId = await listTool(t, owner);
    await requestTool(borrower, toolId);
    await expectError(
      borrower.mutation(api.loans.request, { toolId, startDate: today(), endDate: today() }),
      "CONFLICT",
    );
  });

  test("a decision cannot be made twice", async () => {
    const loanId = await requestTool(borrower, await listTool(t, owner));
    await owner.mutation(api.loans.decline, { loanId });
    await expectError(owner.mutation(api.loans.approve, { loanId }), "CONFLICT");
    await expectError(owner.mutation(api.loans.markReturned, { loanId }), "CONFLICT");
  });

  test("a tool with an approved loan cannot be deleted by its owner", async () => {
    const toolId = await listTool(t, owner);
    const loanId = await requestTool(borrower, toolId);
    await owner.mutation(api.loans.approve, { loanId });
    await expectError(owner.mutation(api.tools.remove, { toolId }), "CONFLICT");
  });

  test("blank and oversized listing fields are refused", async () => {
    await expectError(owner.mutation(api.tools.create, { ...DRILL, name: "  " }), "INVALID");
    await expectError(
      owner.mutation(api.tools.create, { ...DRILL, description: "x".repeat(501) }),
      "INVALID",
    );
  });
});
