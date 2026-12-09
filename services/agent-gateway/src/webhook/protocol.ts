// The webhook agent protocol (docs/plan/contracts.md → Webhook protocol).
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Suggestion, type AgentInstallation } from "@w4/events";
import type { AppView } from "@w4/agent-sdk";

export const SIGNATURE_HEADER = "X-W4-Signature";

/** hex(HMAC-SHA256(secret, rawBody)) */
export function sign(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verify(secret: string, rawBody: string, signature: string): boolean {
  const expected = Buffer.from(sign(secret, rawBody), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export interface WebhookMember {
  userId: string;
  displayName: string;
  isAgent: boolean;
}

export interface WebhookPayload {
  type: "message" | "app_call" | "approval" | "joined";
  agent: { id: string; mxid: string };
  room: { id: string; name: string; members: WebhookMember[] };
  event: { sender: string; senderName: string; body: string; eventId: string; ts: number };
  history: { sender: string; senderName: string; body: string; ts: number }[];
  appCall?: { appEventId: string; name: string; arguments: Record<string, unknown> };
  appState?: Record<string, { version: number; state: Record<string, unknown> }>;
  /** Additive: present for "approval" events. */
  approval?: { requestId: string; status: string; note?: string };
  /** Additive: the sender's install of this agent (plan, the settings they chose, permissions); null if they haven't added it. */
  installation?: AgentInstallation | null;
  /** Additive, "message" events: the apps the message refers to with @ (your own with their template data or HTML, others' state). */
  refs?: { apps: AppView[] };
  /** Additive, "message" events: one of your abilities, if the message invoked it ("@Noa:shortlist …"), and what was written after it. */
  ability?: { name: string; text: string } | null;
}

const SuggestionOut = z.union([z.string(), Suggestion]);

export const WebhookResponse = z
  .object({
    messages: z.array(z.object({ text: z.string().min(1), suggestions: z.array(SuggestionOut).optional() })).default([]),
    apps: z
      .array(
        z.object({
          title: z.string(),
          summary: z.string().default(""),
          icon: z.string().optional(),
          html: z.string().optional(),
          template: z.string().optional(),
          data: z.unknown().optional(),
          state: z.record(z.string(), z.unknown()).default({}),
        }),
      )
      .default([]),
    appResult: z
      .object({ content: z.array(z.record(z.string(), z.unknown())).optional(), structuredContent: z.record(z.string(), z.unknown()).optional(), isError: z.boolean().optional() })
      .optional(),
    appState: z.object({ appEventId: z.string().optional(), patch: z.record(z.string(), z.unknown()), description: z.string().optional() }).optional(),
    /** Changes to your own apps, in place (same app, where people put it, their state kept). */
    revisions: z
      .array(
        z.object({
          appEventId: z.string(),
          note: z.string().min(1).max(200),
          html: z.string().optional(),
          template: z.string().optional(),
          data: z.unknown().optional(),
          title: z.string().max(60).optional(),
          summary: z.string().max(160).optional(),
          icon: z.string().max(40).optional(),
          state: z.object({ patch: z.record(z.string(), z.unknown()).optional(), replace: z.record(z.string(), z.unknown()).optional() }).optional(),
        }),
      )
      .default([]),
  })
  .passthrough();
export type WebhookResponse = z.infer<typeof WebhookResponse>;
