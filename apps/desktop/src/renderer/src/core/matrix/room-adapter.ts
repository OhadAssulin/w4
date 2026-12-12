// Room (matrix-js-sdk) → RoomSnapshot (plain data for the room list).
import { agentFromStateKey, creatorsOf, mayEditLayout, mayGrantLayout, W4, type AgentMode, type AgentOwner, type PowerLevelsContent, type RoomLayout } from "@w4/events";
import { EventType, type MatrixEvent, type Room, type RoomMember } from "matrix-js-sdk";
import { displayName, nickname } from "../contacts";
import { personPicture } from "../faces";
import { fallbackName, isAgent } from "../identity";
import { nameAfterAgent } from "../room-model";
import type { LastEvent, MemberSummary, PreviewKind, RoomSnapshot } from "../types";
import { formatDuration } from "../media/waveform";
import { isVideoCall } from "../call-history";
import { attachmentOf } from "./attachment-content";
import { HIDDEN_TYPES, parseAgentMode, parseAgentOwner, parseAppMessage, parseApprovalRequest, parseDelegation, parseRoomLayout, parseRoomMeta, parseSpend, stripReplyFallback } from "./content";

/** Their own display name (what everyone else sees). */
export function realMemberName(room: Room, userId: string): string {
  const m = room.getMember(userId);
  const name = m?.rawDisplayName;
  return name && name !== userId ? name : fallbackName(userId);
}

/** The name you see: yours for them (W4 contacts), else theirs. */
export function memberName(room: Room, userId: string): string {
  return displayName(userId, realMemberName(room, userId));
}

export function summarizeMember(m: RoomMember): MemberSummary {
  const real = m.rawDisplayName && m.rawDisplayName !== m.userId ? m.rawDisplayName : fallbackName(m.userId);
  const mine = nickname(m.userId);
  return {
    userId: m.userId,
    name: mine ?? real,
    ...(mine && mine !== real ? { realName: real } : {}),
    avatarUrl: personPicture(m.userId, m.getMxcAvatarUrl()),
    isAgent: isAgent(m.userId),
    membership: (m.membership ?? "leave") as MemberSummary["membership"],
    powerLevel: m.powerLevel,
  };
}

function isEdit(ev: MatrixEvent): boolean {
  const rel = ev.getWireContent()["m.relates_to"] as { rel_type?: string } | undefined;
  return rel?.rel_type === "m.replace";
}

/** Describes an event for the sidebar preview, or null if it shouldn't be one. */
export function previewOf(ev: MatrixEvent, room: Room, me: string): LastEvent | null {
  const type = ev.getType();
  if (HIDDEN_TYPES.has(type) || isEdit(ev) || ev.isRedacted() || ev.isState()) return null;
  const sender = ev.getSender() ?? "";
  const base = { senderId: sender, senderName: memberName(room, sender), ts: ev.getTs(), isMine: sender === me };
  const content = ev.getContent();
  let kind: PreviewKind = "text";
  let body = "";
  if (type === "m.room.encrypted" || ev.isDecryptionFailure()) {
    kind = "encrypted";
  } else if (type === "m.room.message") {
    const msgtype = content.msgtype as string | undefined;
    if (msgtype === W4.APP_MSGTYPE) {
      kind = "app";
      body = parseAppMessage(content)?.["w4.app"].title ?? String(content.body ?? "");
    } else if (msgtype === "m.image" || msgtype === "m.file" || msgtype === "m.video" || msgtype === "m.audio") {
      const a = attachmentOf(content);
      kind = a?.kind ?? "file";
      // Photos and videos show their caption; voice its length; files and audio their name.
      body = !a ? "" : a.kind === "voice" ? formatDuration(a.duration) : a.kind === "image" || a.kind === "video" ? (a.caption ?? "") : a.name;
    } else {
      body = stripReplyFallback(String(content.body ?? ""));
    }
  } else if (type === EventType.RTCNotification) {
    kind = "call";
    body = isVideoCall(content) ? "Video call" : "Call";
  } else if (type === W4.APPROVAL_REQUEST) {
    kind = "approval";
    body = parseApprovalRequest(content)?.title ?? "";
  } else if (type === W4.SPEND) {
    kind = "spend";
    body = parseSpend(content)?.description ?? "";
  } else {
    return null;
  }
  return { ...base, kind, body };
}

/** Messages from others after my read receipt (encrypted rooms: computed locally). */
function unreadCount(room: Room, events: MatrixEvent[], me: string): number {
  const readUpTo = room.getEventReadUpTo(me);
  let count = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (!ev) continue;
    if (ev.getId() === readUpTo || ev.getSender() === me) break;
    if (previewOf(ev, room, me)) count++;
    if (count >= 99) break;
  }
  if (readUpTo && !events.some((e) => e.getId() === readUpTo) && count === events.length) {
    return Math.min(99, room.getUnreadNotificationCount() || count);
  }
  return count;
}

/** One-to-one chats without a name of their own are called what you call the other person. */
function roomName(room: Room, dmUserId: string | null): string {
  const explicit = room.currentState.getStateEvents("m.room.name", "")?.getContent()?.name;
  if (dmUserId && !explicit) {
    const mine = nickname(dmUserId);
    if (mine) return mine;
  }
  return room.name || "Conversation";
}

/** w4.agent.owner, trusted only from the agent it describes (state_key = sender). */
function agentOwnersOf(room: Room): Record<string, AgentOwner> {
  const out: Record<string, AgentOwner> = {};
  for (const ev of room.currentState.getStateEvents(W4.AGENT_OWNER)) {
    const agent = ev.getStateKey() ?? "";
    const o = ev.getSender() === agent ? parseAgentOwner(ev.getContent()) : null;
    if (o) out[agent] = o;
  }
  return out;
}

/** w4.agent.mode per agent (people write it with agentStateKey(), agents with their mxid). */
export function agentModesOf(room: Room): Record<string, AgentMode["mode"]> {
  const out: Record<string, AgentMode["mode"]> = {};
  for (const ev of room.currentState.getStateEvents(W4.AGENT_MODE)) {
    const m = parseAgentMode(ev.getContent());
    if (m) out[agentFromStateKey(ev.getStateKey() ?? "")] = m.mode;
  }
  return out;
}

/** Room version 12+: its creators hold every power without being listed in the power levels. */
export function roomCreators(room: Room): string[] {
  const create = room.currentState.getStateEvents("m.room.create", "");
  return create ? creatorsOf({ sender: create.getSender(), content: create.getContent() }) : [];
}

/** The room's layout (w4.layout), who may change it, and whether you may / may give others the permission. */
function layoutOf(room: Room, me: string): { layout: RoomLayout | null; layoutEditors: string[]; canEditLayout: boolean; canGrantLayout: boolean } {
  const layout = parseRoomLayout(room.currentState.getStateEvents(W4.LAYOUT, "")?.getContent() ?? null);
  const pl = (room.currentState.getStateEvents("m.room.power_levels", "")?.getContent() ?? null) as PowerLevelsContent | null;
  const joined = room.getMembers().filter((m) => m.membership === "join" || m.membership === "invite").map((m) => m.userId);
  const creators = roomCreators(room);
  return {
    layout,
    layoutEditors: joined.filter((id) => mayEditLayout(pl, id, creators)),
    canEditLayout: mayEditLayout(pl, me, creators),
    canGrantLayout: mayGrantLayout(pl, me, creators),
  };
}

/** w4.delegation, trusted only when the agent it names created the room. */
function delegationOf(room: Room) {
  const ev = room.currentState.getStateEvents(W4.DELEGATION, "");
  const d = ev ? parseDelegation(ev.getContent()) : null;
  return d && ev?.getSender() === d.agent ? d : null;
}

export function snapshotRoom(room: Room, me: string, dmUserId: string | null): RoomSnapshot {
  const typing = room
    .getMembers()
    .filter((m) => m.typing && m.userId !== me)
    .map(summarizeMember);
  const events = room.getLiveTimeline().getEvents();
  let lastEvent: LastEvent | null = null;
  for (let i = events.length - 1; i >= 0 && !lastEvent; i--) {
    const ev = events[i];
    if (ev) lastEvent = previewOf(ev, room, me);
  }
  const membership = room.getMyMembership() === "invite" ? "invite" : "join";
  const myMember = room.getMember(me);
  const inviter = membership === "invite" ? (myMember?.events.member?.getSender() ?? null) : null;
  const members = room
    .getMembers()
    .filter((m) => m.userId !== me && (m.membership === "join" || m.membership === "invite"))
    .map(summarizeMember);
  const dmMember = dmUserId ? room.getMember(dmUserId) : null;
  const createEvent = room.currentState.getStateEvents("m.room.create", "");
  const metaEvent = room.currentState.getStateEvents(W4.ROOM, "");
  return {
    roomId: room.roomId,
    name: nameAfterAgent(roomName(room, dmUserId), members),
    meta: parseRoomMeta(metaEvent?.getContent() ?? null),
    backgroundBy: metaEvent?.getContent()?.background && metaEvent.getSender() ? memberName(room, metaEvent.getSender()!) : null,
    delegation: delegationOf(room),
    agentOwners: agentOwnersOf(room),
    agentModes: agentModesOf(room),
    ...layoutOf(room, me),
    membership,
    inviterName: inviter ? memberName(room, inviter) : null,
    members,
    lastEvent,
    createdTs: createEvent?.getTs() ?? events[0]?.getTs() ?? 0,
    unread: membership === "join" ? unreadCount(room, events, me) : 0,
    typingNames: typing.map((m) => m.name),
    typingMembers: typing,
    dmUserId,
    encrypted: room.hasEncryptionStateEvent(),
    avatarUrl: dmMember?.getMxcAvatarUrl() ?? room.getMxcAvatarUrl() ?? null,
  };
}
