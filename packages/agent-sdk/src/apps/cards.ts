// Turning AppInput (template / generated HTML / full card) into the
// m.room.message content of an app card.
import { buildAppDocument, byteLength, isTemplateName, renderTemplate, type AppParticipant } from "@w4/app-kit";
import { AppCard, W4, agentIdFromMxid, type ToolResult } from "@w4/events";
import type { AppInput } from "../types.js";
import { randomId } from "../util/async.js";

export const APP_MIME = "text/html;profile=mcp-app";

/**
 * Above this (serialized content bytes), the HTML is uploaded as encrypted
 * media instead of inlined. Matrix caps events at 64 KiB and Megolm
 * ciphertext is base64 (×4/3), so plaintext must stay under ~48 KB.
 */
export const INLINE_EVENT_BUDGET = 46_000;

export interface PreparedApp {
  card: AppCard;
  /** Full document, when it must be uploaded rather than inlined. */
  upload?: string;
  capabilityId?: string;
}

export function initialResult(summary: string, state: Record<string, unknown>, participants: AppParticipant[]): ToolResult {
  return {
    content: summary ? [{ type: "text", text: summary }] : [],
    structuredContent: { state, version: 0, participants },
  };
}

function uriFor(agentMxid: string, kind: string, instanceId: string): string {
  return `ui://w4/${agentIdFromMxid(agentMxid) ?? "agent"}/${kind}/${instanceId}`;
}

/** Pure: build the card for an AppInput. */
export function prepareApp(input: AppInput, agentMxid: string, participants: AppParticipant[]): PreparedApp {
  if ("card" in input) return { card: AppCard.parse(input.card), capabilityId: input.capabilityId };
  const instanceId = randomId("app_", 8);
  let title: string;
  let summary: string;
  let icon: string;
  let html: string;
  let state: Record<string, unknown>;
  let kind: string;
  let csp: { connectDomains: string[]; resourceDomains: string[] } | undefined;
  if ("template" in input) {
    if (!isTemplateName(input.template)) throw new Error(`Unknown template "${String(input.template)}"`);
    const rendered = renderTemplate(input.template, input.data);
    title = input.title ?? rendered.title;
    summary = input.summary ?? rendered.summary;
    icon = input.icon ?? rendered.icon;
    html = rendered.html;
    state = rendered.state;
    kind = `template-${input.template}`;
  } else {
    title = input.title;
    summary = input.summary ?? "";
    icon = input.icon ?? "layout-grid";
    html = input.html;
    state = input.state ?? {};
    kind = "generated";
    if (input.csp) csp = { connectDomains: input.csp.connectDomains ?? [], resourceDomains: input.csp.resourceDomains ?? [] };
  }
  const doc = buildAppDocument({ title, html, state, participants, csp });
  const card = AppCard.parse({
    instanceId,
    title,
    summary,
    icon,
    resource: { uri: uriFor(agentMxid, kind, instanceId), mimeType: APP_MIME, html: doc },
    toolName: "w4_app",
    toolInput: "template" in input ? { template: input.template } : {},
    initialResult: initialResult(summary, state, participants),
    csp,
    displayMode: input.displayMode ?? "panel",
  });
  return { card };
}

/** Pure: m.room.message content for a card. */
export function appMessageContent(card: AppCard, capabilityId?: string): Record<string, unknown> {
  const fallback = card.summary ? `${card.title} — ${card.summary}` : card.title;
  return {
    msgtype: W4.APP_MSGTYPE,
    body: `${fallback} (open in W4 to use this app)`,
    [W4.APP_MSGTYPE]: card,
    [W4.AGENT_KEY]: true,
    ...(capabilityId ? { "w4.capability": capabilityId } : {}),
  };
}

export function needsUpload(content: Record<string, unknown>): boolean {
  return byteLength(JSON.stringify(content)) > INLINE_EVENT_BUDGET;
}
