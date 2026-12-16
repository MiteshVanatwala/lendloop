import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import {
  canonicalRequest,
  isFresh,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verify,
} from "./lib/signing";

/** Signed endpoints for n8n. Everything else n8n might ask for does not exist. */

const MAX_BODY_CHARS = 4_000;
const MAX_FIELD_CHARS = 200;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

type Fields = Record<string, string>;

/**
 * Verifies the signature before anything is parsed. `fields` lists the string
 * properties the JSON body must contain; nothing else is passed on.
 */
function signed(
  fields: readonly string[],
  handler: (ctx: ActionCtx, input: Fields) => Promise<unknown>,
) {
  return httpAction(async (ctx, request) => {
    const secret = process.env.CONVEX_AUTOMATION_SECRET;
    if (!secret) {
      console.error("CONVEX_AUTOMATION_SECRET is not set");
      return json(503, { error: "not_configured" });
    }

    const body = await request.text();
    const timestamp = request.headers.get(TIMESTAMP_HEADER) ?? "";
    const signature = request.headers.get(SIGNATURE_HEADER) ?? "";
    const message = canonicalRequest({
      timestamp,
      method: request.method,
      path: new URL(request.url).pathname,
      body,
    });
    if (
      body.length > MAX_BODY_CHARS ||
      !isFresh(timestamp, Date.now()) ||
      !(await verify(secret, message, signature))
    ) {
      return json(401, { error: "invalid_signature" });
    }

    const input: Fields = {};
    if (fields.length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return json(400, { error: "invalid_json" });
      }
      for (const field of fields) {
        const value = (parsed as Record<string, unknown> | null)?.[field];
        if (typeof value !== "string" || !value || value.length > MAX_FIELD_CHARS) {
          return json(400, { error: `invalid_${field}` });
        }
        input[field] = value;
      }
    }

    const result = await handler(ctx, input);
    return result === null ? json(404, { error: "not_found" }) : json(200, result);
  });
}

const http = httpRouter();

http.route({
  path: "/automation/overdue",
  method: "GET",
  handler: signed([], (ctx) => ctx.runQuery(internal.automation.overdueLoans, {})),
});

http.route({
  path: "/automation/events/claim",
  method: "POST",
  handler: signed(["eventId", "claimant"], (ctx, { eventId, claimant }) =>
    ctx.runMutation(internal.automation.claimEvent, {
      eventId: eventId!,
      claimant: claimant!,
    }),
  ),
});

http.route({
  path: "/automation/reminders/claim",
  method: "POST",
  handler: signed(["loanId", "reminderDate", "claimant"], (ctx, input) =>
    ctx.runMutation(internal.automation.claimReminder, {
      loanId: input.loanId!,
      reminderDate: input.reminderDate!,
      claimant: input.claimant!,
    }),
  ),
});

http.route({
  path: "/automation/events/result",
  method: "POST",
  handler: signed(["eventId", "claimant", "outcome"], (ctx, input) =>
    ctx.runMutation(internal.automation.recordResult, {
      eventId: input.eventId!,
      claimant: input.claimant!,
      // Anything other than an explicit success is recorded as a failure.
      outcome: input.outcome === "delivered" ? "delivered" : "failed",
    }),
  ),
});

http.route({
  path: "/automation/workflow-failures",
  method: "POST",
  handler: signed(["executionId", "workflowName", "failedNode"], (ctx, input) =>
    ctx.runMutation(internal.automation.recordWorkflowFailure, {
      executionId: input.executionId!,
      workflowName: input.workflowName!,
      failedNode: input.failedNode!,
    }),
  ),
});

export default http;
