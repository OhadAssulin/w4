// Room list model: previews, ordering, sections. Pure functions (unit tested).
import { profileOfRoom, type Sidebar, type Workspace } from "@w4/events";
import { plainText, truncate } from "./format";
import type { LastEvent, MemberSummary, RoomKind, RoomSnapshot, RoomSummary } from "./types";

const DEFAULT_ICONS: Record<RoomKind, string> = {
  dm: "message-circle",
  agent: "message-circle",
  group: "users",
  activity: "sparkles",
};

/** The room list line. `withSender: false` (one-to-one chats in W4/Dark) drops "Name:" like WhatsApp. */
export function previewText(last: LastEvent | null, typingNames: string[] = [], withSender = true): string {
  if (typingNames.length === 1) return withSender ? `${typingNames[0]} is typing…` : "typing…";
  if (typingNames.length > 1) return "Several people are typing…";
  if (!last) return "";
  const body = describe(last);
  if (last.kind === "membership" || !withSender) return body;
  return last.isMine ? `You · ${body}` : `${last.senderName}: ${body}`;
}

function describe(last: LastEvent): string {
  switch (last.kind) {
    case "app":
      return truncate(last.body || "Shared an app", 120);
    case "approval":
      return `Needs your approval · ${truncate(last.body, 80)}`;
    case "spend":
      return truncate(last.body, 120);
    case "image":
      return last.body ? `📷 ${truncate(last.body, 110)}` : "📷 Photo";
    case "video":
      return last.body ? `🎬 ${truncate(last.body, 110)}` : "🎬 Video";
    case "voice":
      return `🎤 Voice message${last.body ? ` (${last.body})` : ""}`;
    case "audio":
      return `🎵 ${truncate(last.body || "Audio", 110)}`;
    case "file":
      return `📎 ${truncate(last.body || "File", 110)}`;
    case "encrypted":
      return "Encrypted message";
    case "call":
      return last.body || "Call";
    default:
      return truncate(plainText(last.body), 160);
  }
}

/** The only other member, when that's an agent. */
function soleAgentMember(members: MemberSummary[]): MemberSummary | undefined {
  const [only, ...rest] = members;
  return only?.isAgent && !rest.length ? only : undefined;
}

/** A conversation named after the one agent in it (as the Agent Store starts them) goes by your name for that agent. */
export function nameAfterAgent(name: string, members: MemberSummary[]): string {
  const agent = soleAgentMember(members);
  return agent?.realName && name === agent.realName ? agent.name : name;
}

/** The agent a conversation is with: a one-to-one chat with it, or one named after the only agent in it. */
export function conversationAgent(room: Pick<RoomSummary, "kind" | "dmUserId" | "members" | "name">): string | undefined {
  if (room.kind === "agent") return room.dmUserId ?? room.members.find((m) => m.isAgent)?.userId;
  if (room.kind === "dm") return undefined;
  const agent = soleAgentMember(room.members);
  return agent && room.name === agent.name ? agent.userId : undefined;
}

export function inferKind(s: RoomSnapshot, isAgent: (userId: string) => boolean): RoomKind {
  if (s.meta?.kind && s.meta.kind !== "group") return s.meta.kind;
  if (s.dmUserId) return isAgent(s.dmUserId) ? "agent" : "dm";
  if (s.meta?.kind) return s.meta.kind;
  const others = s.members.filter((m) => m.membership === "join" || m.membership === "invite");
  if (others.length === 1 && others[0]) return others[0].isAgent ? "agent" : "dm";
  return "group";
}

export function summarize(s: RoomSnapshot, sidebar: Sidebar, isAgent: (userId: string) => boolean): RoomSummary {
  const kind = inferKind(s, isAgent);
  return {
    ...s,
    kind,
    icon: s.meta?.icon || DEFAULT_ICONS[kind],
    preview: s.membership === "invite" ? `${s.inviterName ?? "Someone"} invited you` : previewText(s.lastEvent, s.typingNames),
    previewPlain:
      s.membership === "invite"
        ? `${s.inviterName ?? "Someone"} invited you`
        : previewText(s.lastEvent, s.typingNames, kind === "group" || kind === "activity"),
    lastTs: s.lastEvent?.ts ?? s.createdTs,
    pinned: sidebar.pinned.includes(s.roomId),
    workspace: profileOfRoom(sidebar, s.roomId),
    archived: sidebar.archived.includes(s.roomId),
    muted: (sidebar.muted ?? []).includes(s.roomId),
    isAgentRoom: kind === "agent",
  };
}

export function byRecency(a: RoomSummary, b: RoomSummary): number {
  return b.lastTs - a.lastTs || a.name.localeCompare(b.name);
}

export interface Sections {
  invites: RoomSummary[];
  pinned: RoomSummary[];
  recent: RoomSummary[];
  archived: RoomSummary[];
}

/** Splits rooms into sidebar sections for the selected workspace. */
export function buildSections(rooms: RoomSummary[], sidebar: Sidebar, workspace: Workspace): Sections {
  const inWorkspace = rooms.filter((r) => r.workspace === workspace);
  const pinnedOrder = new Map(sidebar.pinned.map((id, i) => [id, i]));
  const invites = inWorkspace.filter((r) => r.membership === "invite").sort(byRecency);
  const joined = inWorkspace.filter((r) => r.membership === "join");
  const pinned = joined
    .filter((r) => r.pinned)
    .sort((a, b) => (pinnedOrder.get(a.roomId) ?? 0) - (pinnedOrder.get(b.roomId) ?? 0));
  // An archived room comes back to Recent when something new arrives after it was archived
  // is handled by the caller un-archiving; here archived rooms simply stay out of Recent.
  const recent = joined.filter((r) => !r.pinned && !r.archived).sort(byRecency);
  const archived = joined.filter((r) => !r.pinned && r.archived).sort(byRecency);
  return { invites, pinned, recent, archived };
}

export function totalUnread(rooms: RoomSummary[]): number {
  return rooms.reduce((n, r) => n + (r.membership === "invite" ? 1 : r.unread), 0);
}

// ---- Sidebar account data edits (pure) ----

export function togglePin(sidebar: Sidebar, roomId: string): Sidebar {
  const pinned = sidebar.pinned.includes(roomId)
    ? sidebar.pinned.filter((id) => id !== roomId)
    : [...sidebar.pinned, roomId];
  return { ...sidebar, pinned, archived: sidebar.archived.filter((id) => id !== roomId) };
}

export function moveToWorkspace(sidebar: Sidebar, roomId: string, workspace: Workspace): Sidebar {
  const workspaces = { ...sidebar.workspaces };
  if (workspace === "personal") delete workspaces[roomId];
  else workspaces[roomId] = workspace;
  return { ...sidebar, workspaces };
}

/** Pure: a profile is gone: its rooms go back to Personal, and it leaves the list. */
export function removeProfile(sidebar: Sidebar, profiles: Sidebar["profiles"] & object, id: string): Sidebar {
  const workspaces = Object.fromEntries(Object.entries(sidebar.workspaces).filter(([, w]) => w !== id));
  return { ...sidebar, workspaces, profiles: profiles.filter((p) => p.id !== id) };
}

export function setMuted(sidebar: Sidebar, roomId: string, muted: boolean): Sidebar {
  const rest = (sidebar.muted ?? []).filter((id) => id !== roomId);
  return { ...sidebar, muted: muted ? [...rest, roomId] : rest };
}

export function setArchived(sidebar: Sidebar, roomId: string, archived: boolean): Sidebar {
  const rest = sidebar.archived.filter((id) => id !== roomId);
  return {
    ...sidebar,
    archived: archived ? [...rest, roomId] : rest,
    pinned: archived ? sidebar.pinned.filter((id) => id !== roomId) : sidebar.pinned,
  };
}
