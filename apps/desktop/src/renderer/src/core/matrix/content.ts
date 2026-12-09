// Parsing W4 event contents with the shared zod schemas.
import {
  AgentCapabilities,
  AgentMode,
  AppMessage,
  AppResult,
  AppUpdate,
  ApprovalRequest,
  Contacts,
  ConversationPrefs,
  ApprovalResponse,
  Delegation,
  Mandate,
  RoomBackgrounds,
  RoomMeta,
  Sidebar,
  SidebarApp,
  SidebarFolder,
  Spend,
  Suggestion,
  W4, AgentOwner, LayoutSite, RoomLayout, Topic } from "@w4/events";
import type { z } from "zod";

function parse<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const r = schema.safeParse(value);
  return r.success ? r.data : null;
}

export const parseAppMessage = (c: unknown) => parse(AppMessage, c);
export const parseAppResult = (c: unknown) => parse(AppResult, c);
export const parseAppUpdate = (c: unknown) => parse(AppUpdate, c);
export const parseApprovalRequest = (c: unknown) => parse(ApprovalRequest, c);
export const parseApprovalResponse = (c: unknown) => parse(ApprovalResponse, c);
export const parseMandate = (c: unknown) => parse(Mandate, c);
export const parseSpend = (c: unknown) => parse(Spend, c);
export const parseRoomMeta = (c: unknown) => parse(RoomMeta, c);
export const parseDelegation = (c: unknown) => parse(Delegation, c);
export const parseAgentMode = (c: unknown) => parse(AgentMode, c);
export const parseAgentOwner = (c: unknown) => parse(AgentOwner, c);
export const parseAgentCapabilities = (c: unknown) => parse(AgentCapabilities, c);
export const parseRoomLayout = (c: unknown) => parse(RoomLayout, c);
export const parseLayoutSite = (c: unknown) => parse(LayoutSite, c);
export const parseTopic = (c: unknown) => parse(Topic, c);
export const parseContacts = (c: unknown) => parse(Contacts, c ?? {}) ?? {};
export const parseBackgrounds = (c: unknown) => parse(RoomBackgrounds, c ?? {}) ?? {};
/** w4.conversations; missing or unreadable: the defaults (auto-delete's clock not started). */
export const parseConversationPrefs = (c: unknown): ConversationPrefs => parse(ConversationPrefs, c ?? {}) ?? ConversationPrefs.parse({});
/** w4.sidebar; a folder, app tab or tab name that doesn't parse is dropped rather than costing you your pins and profiles. */
export function parseSidebar(c: unknown): Sidebar {
  const whole = parse(Sidebar, c ?? {});
  if (whole) return whole;
  const raw = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
  const folders = Array.isArray(raw.folders) ? raw.folders.map((f) => parse(SidebarFolder, f)).filter((f) => f !== null).slice(0, 100) : [];
  const apps = Array.isArray(raw.apps) ? raw.apps.map((a) => parse(SidebarApp, a)).filter((a) => a !== null).slice(0, 100) : undefined;
  const titles = raw.titles && typeof raw.titles === "object" ? Object.fromEntries(Object.entries(raw.titles).filter(([, v]) => typeof v === "string" && v.length <= 200)) : undefined;
  return parse(Sidebar, { ...raw, folders, apps, titles }) ?? { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
}

export function parseSuggestions(content: Record<string, unknown>): Suggestion[] {
  const raw = content[W4.SUGGESTIONS_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => parse(Suggestion, s)).filter((s): s is Suggestion => s !== null).slice(0, 6);
}

/** Message types we render as rows (others are aggregated or hidden). */
export const HIDDEN_TYPES = new Set<string>([
  W4.APP_CALL,
  W4.APP_RESULT,
  W4.APP_UPDATE,
  W4.CONVERT_REQUEST,
  W4.APP_UNDO,
  W4.AGENT_REFRESH,
  W4.APPROVAL_RESPONSE,
  W4.LAYOUT_SITE,
  "m.reaction",
  "m.room.redaction",
]);

/** Strips the "> <@user> quoted" fallback from replies. */
export function stripReplyFallback(body: string): string {
  const lines = body.split("\n");
  let i = 0;
  while (i < lines.length && lines[i]?.startsWith("> ")) i++;
  if (i > 0 && lines[i] === "") i++;
  return i > 0 ? lines.slice(i).join("\n") : body;
}

export function stripHtmlReplyFallback(html: string): string {
  return html.replace(/^<mx-reply>[\s\S]*?<\/mx-reply>/, "");
}
