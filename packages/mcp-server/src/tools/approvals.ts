// Tools for approvals and spending mandates. v1 never moves money.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ApprovalKind, MandatePeriod } from "@w4/events";
import type { ApprovalOutcome } from "@w4/agent-sdk";
import type { Bridge } from "../bridge.js";
import type { Inbox } from "../inbox.js";
import { json, safely } from "./util.js";

/** Puts an approval decision in the inbox once the person answers. */
function notifyInbox(inbox: Inbox, roomId: string, title: string) {
  return (outcome: ApprovalOutcome) =>
    inbox.push({
      kind: "approval",
      roomId,
      requestId: outcome.requestId,
      decision: outcome.status === "approved" ? "approve" : outcome.status === "declined" ? "decline" : "expired",
      title,
      ts: Date.now(),
    });
}

export function registerApprovalTools(server: McpServer, { agent, inbox }: Bridge): void {
  server.registerTool(
    "w4_request_approval",
    {
      title: "Request approval",
      description:
        "Ask a person to approve something (a purchase, sharing data, a new capability). Returns immediately; " +
        "the decision arrives in w4_inbox as an 'approval' item. Never act before it is approved.",
      inputSchema: z.object({
        room_id: z.string(),
        approver: z.string().describe("User id of the person who decides"),
        kind: ApprovalKind.exclude(["mandate"]),
        title: z.string(),
        description: z.string().optional(),
        amount_cents: z.number().int().nonnegative().optional(),
        details: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
      }),
    },
    safely(async (a) => {
      const pending = agent.room(a.room_id).requestApproval({
        approver: a.approver,
        kind: a.kind,
        title: a.title,
        description: a.description,
        amount: a.amount_cents,
        details: a.details,
      });
      void pending.then(notifyInbox(inbox, a.room_id, a.title));
      return json({ status: "waiting", note: "The decision will appear in w4_inbox." });
    }),
  );

}

export function registerMandateTools(server: McpServer, { agent, inbox }: Bridge): void {
  server.registerTool(
    "w4_mandates",
    {
      title: "List mandates",
      description: "Spending mandates in a conversation with remaining budget. Only spend within an active mandate.",
      inputSchema: z.object({ room_id: z.string() }),
    },
    safely(async ({ room_id }) => json({ mandates: await agent.room(room_id).mandates() })),
  );

  server.registerTool(
    "w4_propose_mandate",
    {
      title: "Propose mandate",
      description:
        "Propose a standing budget (e.g. '$20/month for research sources, no new subscriptions'). The owner approves it once; " +
        "the decision arrives in w4_inbox.",
      inputSchema: z.object({
        room_id: z.string(),
        owner: z.string(),
        title: z.string(),
        limit_cents: z.number().int().positive(),
        period: MandatePeriod.default("month"),
        rules: z.array(z.string()).default([]),
        per_purchase_limit_cents: z.number().int().positive().optional(),
      }),
    },
    safely(async (a) => {
      const { mandate, approval } = await agent.room(a.room_id).proposeMandate({
        owner: a.owner,
        title: a.title,
        limit: a.limit_cents,
        period: a.period,
        rules: a.rules,
        perPurchaseLimit: a.per_purchase_limit_cents,
      });
      void approval.then(notifyInbox(inbox, a.room_id, a.title));
      return json({ mandateId: mandate.mandateId, status: mandate.status });
    }),
  );

  server.registerTool(
    "w4_record_spend",
    {
      title: "Record spend",
      description: "Record a purchase under an active mandate (v1: simulated, no money moves). Rejected if over budget or rules.",
      inputSchema: z.object({
        room_id: z.string(),
        mandate_id: z.string(),
        amount_cents: z.number().int().positive(),
        description: z.string(),
        merchant: z.string().optional(),
      }),
    },
    safely(async (a) =>
      json(
        await agent.room(a.room_id).recordSpend({
          mandateId: a.mandate_id,
          amount: a.amount_cents,
          description: a.description,
          merchant: a.merchant,
        }),
      ),
    ),
  );
}
