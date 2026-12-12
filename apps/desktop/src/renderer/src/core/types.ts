// Plain data the UI renders. Built from matrix-js-sdk objects by the adapters,
// so components never touch the SDK.
import type { AppCard, ApprovalRequest, Delegation, Mandate, RoomLayout, RoomMeta, Spend, Suggestion, ToolResult, Workspace, AgentOwner, AgentMode, AiGenerated } from "@w4/events";

export type RoomKind = RoomMeta["kind"];

export interface MemberSummary {
  userId: string;
  /** What you call them (your name for them, else theirs). */
  name: string;
  /** Their own name, when you renamed them. */
  realName?: string;
  avatarUrl: string | null;
  isAgent: boolean;
  membership: "join" | "invite" | "leave" | "ban" | "knock";
  powerLevel: number;
}

export type PreviewKind =
  | "text"
  | "app"
  | "approval"
  | "spend"
  | "image"
  | "video"
  | "audio"
  | "voice"
  | "file"
  | "encrypted"
  | "membership"
  | "call";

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
  /** Who last set the background everyone here sees (meta.background), by name. */
  backgroundBy?: string | null;
  /** An agent started this conversation on someone's behalf. */
  delegation: Delegation | null;
  /** Whose agent each agent here is, and the name, gender and picture its owner gave it (w4.agent.owner, by the agent). */
  agentOwners: Record<string, AgentOwner>;
  /** How each agent here takes part (w4.agent.mode). */
  agentModes: Record<string, AgentMode["mode"]>;
  /** The room split into areas (w4.layout), or null: just the conversation. */
  layout: RoomLayout | null;
  /** Who may change the layout (people and agents here, you included). */
  layoutEditors: string[];
  /** You may change the layout / give others the permission. */
  canEditLayout: boolean;
  canGrantLayout: boolean;
  membership: "join" | "invite";
  inviterName: string | null;
  members: MemberSummary[];
  lastEvent: LastEvent | null;
  createdTs: number;
  unread: number;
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
  /** New messages here don't notify. */
  muted: boolean;
}

export interface Reaction {
  key: string;
  count: number;
  mine: boolean;
  myEventId: string | null;
  /** Who reacted, in the order they did. */
  by: { userId: string; name: string }[];
}

export type AttachmentKind = "image" | "video" | "audio" | "voice" | "file";

/** A stored blob: mxc:// URL (unencrypted rooms) or EncryptedFile JSON (encrypted rooms). */
export interface MediaRef {
  url: string | null;
  file: Record<string, unknown> | null;
  mimetype: string;
}

export interface Attachment extends MediaRef {
  kind: AttachmentKind;
  name: string;
  /** What the sender wrote with it (MSC2530: a body that isn't the file name). */
  caption: string | null;
  size: number | null;
  width: number | null;
  height: number | null;
  /** Playback length in ms (video, audio, voice). */
  duration: number | null;
  /** Voice messages: loudness over time, 0–1. */
  waveform: number[] | null;
  /** A poster frame (videos) or preview. */
  thumbnail: (MediaRef & { width: number | null; height: number | null }) | null;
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
  /** In a thread: its root message's event id. */
  threadRoot?: string;
  /** A thread hangs off this message (Slack-style replies). */
  thread?: ThreadSummary;
}

export interface ThreadSummary {
  count: number;
  lastTs: number;
  /** Who replied, most recent first (max 4). */
  participants: { userId: string; name: string; avatarUrl: string | null; isAgent: boolean }[];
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
  /** It starts a topic (w4.topic): a named thread a chat area can show. */
  topic?: string;
  /** The sender sent it from an App AI result (ai.w4.generated): "AI summary · Claude Sonnet 5.5" on the bubble. */
  generated?: AiGenerated;
}

/** An app its agent changed in place: the latest change (w4.revision on the card's edit). */
export interface AppRevisionView {
  /** Counts changes (the original is 0). */
  n: number;
  /** The version it came from (none: nothing to undo). */
  from?: number;
  /** Set when Undo put back that version. */
  restores?: number;
  /** Who asked for it. */
  by?: string;
  byName?: string;
  note: string;
  /** The edit's event id: the frame reloads when it changes. */
  editId: string;
  editedAt: number;
}

export interface AppItem extends ItemBase {
  kind: "app";
  card: AppCard;
  /** Set once its agent changed it in place. */
  revision?: AppRevisionView;
  reactions: Reaction[];
  suggestions: Suggestion[];
  /** "Convert to inline UI": the sender's own message this app takes the place of. */
  replaces?: string;
  /** Set once it has: the text it replaced. */
  replacedText?: string;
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
  /** Sent before this device signed in: its key comes from your key backup (or another of your devices). */
  historical?: boolean;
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
  agentModes: Record<string, AgentMode["mode"]>;
  /** Capability ids per agent mxid (w4.agent.capabilities state). */
  agentCapabilities: Record<string, string[]>;
  /** Thread replies by root event id, oldest first. They stay out of `items`. */
  threads: Record<string, TimelineItem[]>;
  /** Website areas' pages (w4.layout.site) by event id, from people who could change the layout. */
  sites: Record<string, SiteEvent>;
  loaded: boolean;
}

/** A website area's page, as an editor last moved it. */
export interface SiteEvent {
  area: string;
  url: string;
  title?: string;
  sender: string;
  senderName: string;
  ts: number;
}
