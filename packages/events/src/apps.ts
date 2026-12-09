// Interactive apps in conversations, built on the MCP Apps standard.
//
// An agent posts an app card (m.room.message with msgtype "w4.app").
// Clients render the HTML in a sandboxed iframe and speak the MCP Apps
// JSON-RPC protocol with it. Tool calls from the app travel to the agent
// as encrypted room events (w4.app.call), so this works the same for
// first-party agents and bring-your-own agents running anywhere.
import { z } from "zod";
import { W4 } from "./types.js";

/** MIME type of an MCP Apps UI resource. */
export const APP_MIME = "text/html;profile=mcp-app";

/** Subset of MCP CallToolResult that apps receive. */
export const ToolResult = z.object({
  content: z.array(z.record(z.string(), z.unknown())).default([]),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
  isError: z.boolean().optional(),
});
export type ToolResult = z.infer<typeof ToolResult>;

/** Where the app's HTML lives. Inline for small apps, encrypted media otherwise. */
export const AppResource = z.object({
  /** MCP UI resource URI, e.g. "ui://guitar-studio/main". */
  uri: z.string(),
  mimeType: z.string().default(APP_MIME),
  /** Inline HTML (keep under ~48 KB so the event fits Matrix limits). */
  html: z.string().optional(),
  /** mxc:// URL of the HTML when uploaded as media (unencrypted rooms). */
  url: z.string().optional(),
  /** Matrix EncryptedFile JSON when uploaded as encrypted media. */
  file: z.record(z.string(), z.unknown()).optional(),
});
export type AppResource = z.infer<typeof AppResource>;

/** Domains the app may contact. Empty = no network (the default). */
export const AppCsp = z.object({
  connectDomains: z.array(z.string()).default([]),
  resourceDomains: z.array(z.string()).default([]),
});

export const AppCard = z.object({
  /** Stable id of this app instance (the agent picks it). */
  instanceId: z.string(),
  title: z.string(),
  summary: z.string().default(""),
  /** Lucide icon name for the card tile, e.g. "guitar", "calendar". */
  icon: z.string().default("layout-grid"),
  resource: AppResource,
  /** The tool call this app visualises (MCP Apps tool-input). */
  toolName: z.string().optional(),
  toolInput: z.record(z.string(), z.unknown()).default({}),
  /** Initial tool result / shared state (MCP Apps tool-result). */
  initialResult: ToolResult.optional(),
  csp: AppCsp.optional(),
  /** Preferred presentation when opened. */
  displayMode: z.enum(["panel", "inline", "fullscreen"]).default("panel"),
});
export type AppCard = z.infer<typeof AppCard>;

/** Content of the m.room.message carrying an app card. */
export const AppMessage = z.object({
  msgtype: z.literal(W4.APP_MSGTYPE),
  /** Plain-text fallback for clients that don't render apps. */
  body: z.string(),
  [W4.APP_MSGTYPE]: AppCard,
});
export type AppMessage = z.infer<typeof AppMessage>;

/**
 * w4.convert.request: participant → agent. "Convert to inline UI" on one of the
 * agent's messages. The agent answers with an app message whose "w4.replaces" is
 * `target`; W4 shows that app where the message was, instead of its text.
 */
export const ConvertRequest = z.object({
  /** The agent asked: the message's sender. */
  agent: z.string(),
  /** Event id of the agent's message to turn into a UI. */
  target: z.string(),
  requestId: z.string(),
});
export type ConvertRequest = z.infer<typeof ConvertRequest>;

/**
 * In an app message's m.new_content (an m.replace of the card, by the app's agent):
 * which change this is. The original card is version 0.
 */
export const AppRevision = z.object({
  /** Counts changes: 1 for the first. */
  n: z.number().int().positive(),
  /** The version this one was based on (none: it's the original again, nothing to undo). */
  from: z.number().int().nonnegative().optional(),
  /** Set when Undo put back version `restores`. */
  restores: z.number().int().nonnegative().optional(),
  /** Who asked for it (a person or agent in the room). */
  by: z.string().max(255).optional(),
  /** One line on what changed: "Added a price filter". */
  note: z.string().max(200).default(""),
});
export type AppRevision = z.infer<typeof AppRevision>;

/** w4.app.undo: anyone in the room → the app's agent. "Put back the version before this one." */
export const AppUndo = z.object({
  appEventId: z.string().max(255),
  /** The app's agent (the card's sender). */
  agent: z.string().max(255),
  /** The revision on screen when Undo was chosen; ignored if the app changed again since. */
  revision: z.number().int().positive(),
  requestId: z.string().max(64),
});
export type AppUndo = z.infer<typeof AppUndo>;

/** w4.app.call: participant → agent. */
export const AppCall = z.object({
  /** Event id of the app card message. */
  appEventId: z.string(),
  callId: z.string(),
  /** Agent that owns the app (the card's sender). */
  agent: z.string(),
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).default({}),
});
export type AppCall = z.infer<typeof AppCall>;

/** w4.app.result: agent → caller (everyone can see it, only the caller waits on it). */
export const AppResult = z.object({
  appEventId: z.string(),
  callId: z.string(),
  result: ToolResult,
});
export type AppResult = z.infer<typeof AppResult>;

/** w4.app.update: new shared state for every participant's copy of the app. */
export const AppUpdate = z.object({
  appEventId: z.string(),
  /** Monotonic version; clients ignore updates older than what they have. */
  version: z.number().int().nonnegative(),
  result: ToolResult,
});
export type AppUpdate = z.infer<typeof AppUpdate>;

/**
 * Host tools every W4 app can call through MCP `tools/call`,
 * handled by the owning agent. Generated apps rely on these for
 * multiplayer state without writing any server code.
 */
export const HOST_TOOLS = {
  /** Merge a JSON patch into the app's shared state and broadcast it. */
  STATE_UPDATE: "w4_state_update",
  /** Read the current shared state. */
  STATE_GET: "w4_state_get",
  /** Ask the owning agent to do something; it may reply in chat or update the app. */
  ASK_AGENT: "w4_ask_agent",
  /**
   * Send what someone filled in (a form's answers) to the owning agent (SubmitArgs).
   * Saved in the app's shared state first, then the agent answers in the app or in chat.
   */
  SUBMIT: "w4_submit",
} as const;

export const StateUpdateArgs = z.object({
  /** Shallow-merged into state. Use null to delete a key. */
  patch: z.record(z.string(), z.unknown()),
  /** Optional human-readable description shown in the activity log. */
  description: z.string().optional(),
});
