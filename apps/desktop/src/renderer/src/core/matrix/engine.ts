// Sync engine: listens to matrix-js-sdk and publishes plain snapshots into the
// zustand stores, batched so a burst of sync events costs one render.
import { clearActivity, onActivityToDevice } from "./agent-activity";
import { onCallEvent, unwatchCalls, watchCalls } from "../calls/presence";
import { W4 } from "@w4/events";
import {
  ClientEvent,
  EventType,
  MatrixEventEvent,
  RoomEvent,
  RoomMemberEvent,
  RoomStateEvent,
  SyncState,
  type MatrixClient,
  type MatrixEvent,
  type Room,
} from "matrix-js-sdk";
import { CryptoEvent } from "matrix-js-sdk/lib/crypto-api";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useTimeline } from "@/stores/timeline";
import { activeRoomId, useUi } from "@/stores/ui";
import { appCalls } from "../apps/registry";
import { bridge } from "../config";
import { isAgent } from "../identity";
import { badgeEnabled } from "../preferences";
import { summarize, totalUnread } from "../room-model";
import type { RoomSummary } from "../types";
import { autoJoinFriendInvites, watchFriendInvites } from "./auto-join";
import { setContacts } from "../contacts";
import { setBackgrounds } from "../backgrounds";
import { parseAppResult, parseSidebar } from "./content";
import { onIncomingVerification } from "./incoming-verification";
import { notifyIfNeeded } from "./notify";
import { previewOf, snapshotRoom } from "./room-adapter";
import { buildTimeline } from "./timeline-adapter";
import { onContinuityAccountData, startContinuity } from "../continuity";
import { restoreHistoryFromBackup } from "./crypto";

const dirtyList = new Set<string>();
const dirtyTimeline = new Set<string>();
const paginating = new Set<string>();
let allDirty = true;
let timer: ReturnType<typeof setTimeout> | null = null;
let prepared = false;
let dmByRoom = new Map<string, string>();
let client: MatrixClient | null = null;
let unsubscribeUi: (() => void) | null = null;
let unsubscribeSocial: (() => void) | null = null;

export function isPrepared(): boolean {
  return prepared;
}

function schedule(): void {
  if (timer) return;
  timer = setTimeout(flush, 24);
}

export function markRoom(roomId: string | undefined, timeline = true): void {
  if (!roomId) return;
  dirtyList.add(roomId);
  if (timeline) dirtyTimeline.add(roomId);
  schedule();
}

export function markAll(): void {
  allDirty = true;
  schedule();
}

function readDirectMap(c: MatrixClient): void {
  const direct = (c.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>;
  dmByRoom = new Map();
  for (const [userId, rooms] of Object.entries(direct)) for (const r of rooms) dmByRoom.set(r, userId);
}

export function dmRoomFor(userId: string): string | null {
  for (const [roomId, uid] of dmByRoom) {
    if (uid !== userId) continue;
    const room = client?.getRoom(roomId);
    if (room && (room.getMyMembership() === "join" || room.getMyMembership() === "invite")) return roomId;
  }
  return null;
}

function visibleRooms(c: MatrixClient): Room[] {
  return c.getRooms().filter((r) => {
    const m = r.getMyMembership();
    return (m === "join" || m === "invite") && !r.isSpaceRoom();
  });
}

function flush(): void {
  timer = null;
  const c = client;
  if (!c) return;
  const me = c.getSafeUserId();
  const { sidebar } = useRooms.getState();
  const prev = useRooms.getState().rooms;
  const next: Record<string, RoomSummary> = {};
  for (const room of visibleRooms(c)) {
    const id = room.roomId;
    const old = prev[id];
    next[id] =
      allDirty || dirtyList.has(id) || !old ? summarize(snapshotRoom(room, me, dmByRoom.get(id) ?? null), sidebar, isAgent) : old;
  }
  const watched = activeRoomId(useUi.getState().view);
  const timelines = allDirty ? new Set(Object.keys(useTimeline.getState().byRoom)) : new Set(dirtyTimeline);
  if (watched && (allDirty || dirtyTimeline.has(watched))) timelines.add(watched);
  allDirty = false;
  dirtyList.clear();
  dirtyTimeline.clear();
  useRooms.getState().setRooms(next);
  for (const roomId of timelines) {
    const room = c.getRoom(roomId);
    if (room && (roomId === watched || useTimeline.getState().byRoom[roomId])) {
      useTimeline.getState().setTimeline(roomId, buildTimeline(room, me, paginating.has(roomId)));
    }
  }
  bridge.setBadge(badgeEnabled() ? totalUnread(Object.values(next)) : 0);
  if (watched) maybeSendReceipt(c, watched);
}

let lastReceipt = "";
function maybeSendReceipt(c: MatrixClient, roomId: string): void {
  if (!useUi.getState().focused || !prepared) return;
  const room = c.getRoom(roomId);
  const events = room?.getLiveTimeline().getEvents() ?? [];
  const last = [...events].reverse().find((e) => e.getId()?.startsWith("$"));
  if (!room || !last) return;
  const id = last.getId() ?? "";
  if (id === lastReceipt || room.getEventReadUpTo(c.getSafeUserId()) === id) return;
  lastReceipt = id;
  void c.sendReadReceipt(last).catch(() => undefined);
}

/** Re-render a room's timeline now (e.g. when it is opened). */
export function refreshRoom(roomId: string): void {
  markRoom(roomId);
}

export async function paginate(roomId: string): Promise<void> {
  const c = client;
  const room = c?.getRoom(roomId);
  if (!c || !room || paginating.has(roomId)) return;
  paginating.add(roomId);
  markRoom(roomId);
  try {
    await c.scrollback(room, 40);
  } finally {
    paginating.delete(roomId);
    markRoom(roomId);
  }
}

async function onLiveEvent(c: MatrixClient, ev: MatrixEvent, room: Room): Promise<void> {
  await c.decryptEventIfNeeded(ev);
  if (ev.getType() === W4.APP_RESULT) {
    const result = parseAppResult(ev.getContent());
    if (result) appCalls.handleResult(result);
    return;
  }
  if (onCallEvent(c, ev, room)) return;
  // An agent's message (or app) means its "working on…" status is over.
  if (ev.getType() === "m.room.message" && ev.getSender()) clearActivity(room.roomId, ev.getSender() ?? "");
  const me = c.getSafeUserId();
  const preview = previewOf(ev, room, me);
  if (preview && prepared) notifyIfNeeded(room, preview, ev);
}

let stopContinuity: (() => void) | null = null;

export function attachEngine(c: MatrixClient): void {
  client = c;
  prepared = false;
  readDirectMap(c);
  useRooms.getState().setSidebar(parseSidebar(c.getAccountData(W4.SIDEBAR as never)?.getContent()));
  setContacts(c.getAccountData(W4.CONTACTS as never)?.getContent());
  setBackgrounds(c.getAccountData(W4.BACKGROUNDS as never)?.getContent());
  c.on(ClientEvent.Sync, (state) => {
    const sync = state === SyncState.Error ? "offline" : state === SyncState.Reconnecting ? "offline" : "live";
    if (state === SyncState.Prepared || state === SyncState.Syncing) {
      if (!prepared) {
        prepared = true;
        useRooms.getState().setLoaded(true);
      }
      markAll();
    }
    useSession.getState().set({ sync: state === SyncState.Prepared || state === SyncState.Syncing ? "live" : sync });
  });
  c.on(RoomEvent.Timeline, (ev, room, toStart, _removed, data) => {
    markRoom(room?.roomId);
    if (room && !toStart && data.liveEvent) void onLiveEvent(c, ev, room);
  });
  c.on(MatrixEventEvent.Decrypted, (ev) => markRoom(ev.getRoomId()));
  c.on(RoomEvent.LocalEchoUpdated, (_ev, room) => markRoom(room.roomId));
  c.on(RoomEvent.Redaction, (_ev, room) => markRoom(room.roomId));
  c.on(RoomEvent.Receipt, (_ev, room) => markRoom(room.roomId, false));
  c.on(RoomEvent.Name, (room) => markRoom(room.roomId, false));
  c.on(RoomEvent.TimelineReset, (room) => markRoom(room?.roomId));
  c.on(RoomEvent.MyMembership, (_room, membership) => {
    markAll();
    if (membership === "invite") {
      autoJoinFriendInvites(c);
      // The invite's state (who invited us) can land just after the membership change.
      setTimeout(() => autoJoinFriendInvites(c), 1500);
    }
  });
  c.on(RoomStateEvent.Events, (ev) => {
    markRoom(ev.getRoomId());
    const room = c.getRoom(ev.getRoomId() ?? "");
    if (ev.getType() === "m.room.member" && ev.getStateKey() === c.getUserId() && room?.getMyMembership() === "invite") autoJoinFriendInvites(c);
  });
  c.on(RoomMemberEvent.Typing, (_ev, member) => {
    if (!member.typing) clearActivity(member.roomId, member.userId);
    markRoom(member.roomId, false);
  });
  c.on(ClientEvent.ToDeviceEvent, (ev) => void onActivityToDevice(c, ev).catch(() => undefined));
  c.on(RoomMemberEvent.Name, (_ev, member) => markRoom(member.roomId));
  c.on(ClientEvent.Room, () => markAll());
  c.on(ClientEvent.DeleteRoom, () => markAll());
  c.on(ClientEvent.AccountData, (ev) => {
    if (ev.getType() === W4.SIDEBAR) useRooms.getState().setSidebar(parseSidebar(ev.getContent()));
    if (ev.getType() === W4.CONTACTS) setContacts(ev.getContent());
    if (ev.getType() === W4.BACKGROUNDS) setBackgrounds(ev.getContent());
    onContinuityAccountData(ev.getType(), ev.getContent());
    if (ev.getType() === "m.direct") readDirectMap(c);
    markAll();
  });
  c.on(CryptoEvent.VerificationRequestReceived, onIncomingVerification);
  // Another of my devices shared the key backup's key with this one: unlock the history.
  c.on(CryptoEvent.KeyBackupDecryptionKeyCached, () =>
    void restoreHistoryFromBackup((n) => useUi.getState().toast(`Older messages unlocked (${n} keys)`, "success")),
  );
  stopContinuity?.();
  stopContinuity = startContinuity(c);
  watchCalls(c);
  unsubscribeSocial?.();
  unsubscribeSocial = watchFriendInvites(c);
  unsubscribeUi?.();
  unsubscribeUi = useUi.subscribe((s, p) => {
    if (s.view !== p.view) {
      const id = activeRoomId(s.view);
      if (id) markRoom(id);
    }
    if (s.focused && !p.focused) markAll();
  });
}

export function detachEngine(): void {
  stopContinuity?.();
  stopContinuity = null;
  unsubscribeUi?.();
  unsubscribeUi = null;
  unsubscribeSocial?.();
  unsubscribeSocial = null;
  unwatchCalls();
  client?.removeAllListeners();
  client = null;
  prepared = false;
  dirtyList.clear();
  dirtyTimeline.clear();
}
