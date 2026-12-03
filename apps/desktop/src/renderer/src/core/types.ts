// Plain data the UI renders. Built from matrix-js-sdk objects by the adapters,
// so components never touch the SDK.
import type { AppCard, ApprovalRequest, Mandate, RoomMeta, Spend, Suggestion, ToolResult, Workspace } from "@w4/events";

export type RoomKind = RoomMeta["kind"];

export interface MemberSummary {
  userId: string;
  name: string;
  avatarUrl: string | null;
  isAgent: boolean;
  membership: "join" | "invite" | "leave" | "ban" | "knock";
  powerLevel: number;
}

export type PreviewKind = "text" | "app" | "approval" | "spend" | "image" | "file" | "encrypted" | "membership" | "call";

export interface LastEvent {
  senderId: string;
  senderName: string;
  ts: number;
  kind: PreviewKind;
  body: string;
  isMine: boolean;
}

export interface RoomSnapshot {
  roomId: string;
  name: string;
  meta: RoomMeta | null;
  membership: "join" | "invite";
  inviterName: string | null;
  members: MemberSummary[];
  lastEvent: LastEvent | null;
  createdTs: number;
  unread: number;
  highlight: boolean;
  typingNames: string[];
  /** Who is typing right now (people and agents), for the bubble in the timeline. */
  typingMembers: MemberSummary[];
  dmUserId: string | null;
  encrypted: boolean;
  avatarUrl: string | null;
}

export interface RoomSummary extends RoomSnapshot {
  kind: RoomKind;
  icon: string;
  preview: string;
  /** Like `preview`, without "Name:" in one-to-one chats (W4 / Dark list). */
  previewPlain: string;
  lastTs: number;
  pinned: boolean;
  workspace: Workspace;
  archived: boolean;
  isAgentRoom: boolean;
}

export interface Reaction {
  key: string;
  count: number;
  mine: boolean;
  myEventId: string | null;
  /** Who reacted, in the order they did. */
  by: { userId: string; name: string }[];
}

export interface Attachment {
  kind: "image" | "file";
  name: string;
  mimetype: string;
  size: number | null;
  /** mxc:// URL (unencrypted) */
  url: string | null;
  /** EncryptedFile JSON for encrypted rooms */
  file: Record<string, unknown> | null;
  width: number | null;
  height: number | null;
}

export type SendStatus = "sent" | "sending" | "failed";

interface ItemBase {
  id: string;
  /** Stable key for React (txn id for local echoes so they don't remount). */
  key: string;
  senderId: string;
  senderName: string;
  senderAvatar: string | null;
  isAgent: boolean;
  isMine: boolean;
  ts: number;
  status: SendStatus;
}

export interface MessageItem extends ItemBase {
  kind: "message";
  body: string;
  html: string | null;
  edited: boolean;
  redacted: boolean;
  notice: boolean;
  replyTo: { id: string; senderName: string; body: string } | null;
  reactions: Reaction[];
  suggestions: Suggestion[];
  attachment: Attachment | null;
  mentionsMe: boolean;
}

export interface AppItem extends ItemBase {
  kind: "app";
  card: AppCard;
  reactions: Reaction[];
  suggestions: Suggestion[];
}

export interface ApprovalItem extends ItemBase {
  kind: "approval";
  request: ApprovalRequest;
  response: { decision: "approve" | "decline"; by: string; byName: string; ts: number } | null;
}

export interface SpendItem extends ItemBase {
  kind: "spend";
  spend: Spend;
}

export interface MandateItem extends ItemBase {
  kind: "mandate";
  mandateId: string;
}

export interface SystemItem extends ItemBase {
  kind: "system";
  text: string;
}

export interface UndecryptableItem extends ItemBase {
  kind: "undecryptable";
}

/** A call that was started in the room, with what happened to it (see core/call-history.ts). */
export interface CallItem extends ItemBase {
  kind: "call";
  video: boolean;
  outcome: "answered" | "missed" | "declined" | "no-answer";
  declinedByName: string | null;
  durationMs: number | null;
  /** The newest call in the room: it may still be in progress. */
  latest: boolean;
}

export type TimelineItem =
  | MessageItem
  | AppItem
  | ApprovalItem
  | SpendItem
  | MandateItem
  | SystemItem
  | UndecryptableItem
  | CallItem;

export interface AppState {
  version: number;
  result: ToolResult;
}

export interface RoomTimeline {
  items: TimelineItem[];
  canPaginate: boolean;
  paginating: boolean;
  appStates: Record<string, AppState>;
  mandates: Mandate[];
  spends: Spend[];
  /** Agent mode per agent mxid (w4.agent.mode state). */
  agentModes: Record<string, "mention" | "active" | "direct">;
  /** Capability ids per agent mxid (w4.agent.capabilities state). */
  agentCapabilities: Record<string, string[]>;
  loaded: boolean;
}
