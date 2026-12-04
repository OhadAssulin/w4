// The webhook agent protocol (docs/plan/contracts.md → Webhook protocol).
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AgentInstallation } from "@w4/events";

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
}

const SuggestionOut = z.union([z.string(), z.object({ label: z.string(), prompt: z.string().optional(), mention: z.string().optional() })]);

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
  })
  .passthrough();
export type WebhookResponse = z.infer<typeof WebhookResponse>;
