import type { LastEvent, MessageItem, RoomSnapshot } from "../types";

export function snapshot(patch: Partial<RoomSnapshot> & { roomId: string }): RoomSnapshot {
  return {
    name: patch.roomId,
    meta: null,
    delegation: null,
    membership: "join",
    inviterName: null,
    members: [],
    agentOwners: {},
    agentModes: {},
    layout: null,
    layoutEditors: [],
    canEditLayout: false,
    canGrantLayout: false,
    lastEvent: null,
    createdTs: 1,
    unread: 0,
    highlight: false,
    typingNames: [],
    typingMembers: [],
    dmUserId: null,
    encrypted: true,
    avatarUrl: null,
    ...patch,
  };
}

export function last(patch: Partial<LastEvent>): LastEvent {
  return { senderId: "@maya:w4.local", senderName: "Maya", ts: 1000, kind: "text", body: "hi", isMine: false, ...patch };
}

let n = 0;
export function msg(patch: Partial<MessageItem>): MessageItem {
  n++;
  return {
    kind: "message",
    id: `$e${n}`,
    key: `$e${n}`,
    senderId: "@maya:w4.local",
    senderName: "Maya",
    senderAvatar: null,
    isAgent: false,
    isMine: false,
    ts: Date.UTC(2026, 11, 1, 10, 24),
    status: "sent",
    body: "hello",
    html: null,
    edited: false,
    redacted: false,
    notice: false,
    replyTo: null,
    reactions: [],
    suggestions: [],
    attachment: null,
    mentionsMe: false,
    ...patch,
  };
}
