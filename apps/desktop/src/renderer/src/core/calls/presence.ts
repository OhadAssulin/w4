// Who is in each room's call, and incoming calls (rings for DMs, notices for groups).
import { EventType, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk";
import { MatrixRTCSessionEvent, MatrixRTCSessionManagerEvents, type MatrixRTCSession } from "matrix-js-sdk/lib/matrixrtc/index.js";
import { useUi } from "@/stores/ui";
import { bridge } from "../config";
import { isVideoCall } from "../call-history";
import { currentCallRoom, leaveCall } from "./calls";
import { startRinging, stopRinging } from "./ringtone";
import { useCalls } from "./store";
import { brandName } from "../brand";

const DEFAULT_LIFETIME_MS = 90_000;
let client: MatrixClient | null = null;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
const watched = new Map<string, () => void>();

function membersOf(session: MatrixRTCSession): string[] {
  return [...new Set(session.memberships.map((m) => m.userId))];
}

function track(roomId: string, session: MatrixRTCSession): void {
  if (watched.has(roomId)) return;
  const update = () => {
    const users = membersOf(session);
    useCalls.getState().setInCall(roomId, users);
    const ring = useCalls.getState().incoming;
    const me = client?.getSafeUserId();
    // Stop ringing once the call is over, or once I answered on another device.
    if (ring?.roomId === roomId && (users.length === 0 || (me && users.includes(me)))) dismissIncoming();
  };
  session.on(MatrixRTCSessionEvent.MembershipsChanged, update);
  watched.set(roomId, () => session.off(MatrixRTCSessionEvent.MembershipsChanged, update));
  update();
}

export function watchCalls(c: MatrixClient): void {
  client = c;
  const mgr = c.matrixRTC;
  mgr.on(MatrixRTCSessionManagerEvents.SessionStarted, (roomId, session) => track(roomId, session));
  mgr.on(MatrixRTCSessionManagerEvents.SessionEnded, (roomId) => useCalls.getState().setInCall(roomId, []));
  for (const room of c.getRooms()) {
    const session = mgr.getRoomSession(room);
    track(room.roomId, session);
  }
}

export function unwatchCalls(): void {
  for (const off of watched.values()) off();
  watched.clear();
  dismissIncoming();
  client = null;
  useCalls.getState().reset();
}

/** Called for every new (decrypted) room event; returns true if it was call signalling. */
export function onCallEvent(c: MatrixClient, ev: MatrixEvent, room: Room): boolean {
  const type = ev.getType();
  if (type === EventType.RTCDecline) {
    onDecline(c, ev, room);
    return true;
  }
  if (type !== EventType.RTCNotification) return false;
  const content = ev.getContent() as { notification_type?: string; lifetime?: number; sender_ts?: number; "m.call.intent"?: string };
  const sender = ev.getSender() ?? "";
  if (sender === c.getSafeUserId() || currentCallRoom() === room.roomId) return true;
  const sentAt = Math.min(content.sender_ts ?? ev.getTs(), ev.getTs() + 5_000);
  const expiresAt = sentAt + Math.min(content.lifetime ?? DEFAULT_LIFETIME_MS, 120_000);
  if (expiresAt <= Date.now()) return true;
  const video = isVideoCall(content);
  const name = room.getMember(sender)?.name ?? sender;
  if (content.notification_type === "ring") {
    useCalls.getState().set({ incoming: { roomId: room.roomId, eventId: ev.getId() ?? "", senderId: sender, video, expiresAt } });
    startRinging();
    if (ringTimer) clearTimeout(ringTimer);
    ringTimer = setTimeout(() => missed(name, video, room.roomId), expiresAt - Date.now());
    bridge.notify({ title: name, body: video ? "Incoming video call" : "Incoming call", roomId: room.roomId });
  } else {
    bridge.notify({ title: room.name || brandName(), body: `${name} started a call`, roomId: room.roomId });
  }
  return true;
}

function onDecline(c: MatrixClient, ev: MatrixEvent, room: Room): void {
  if (ev.getSender() === c.getSafeUserId() || currentCallRoom() !== room.roomId) return;
  const name = room.getMember(ev.getSender() ?? "")?.name ?? "They";
  useUi.getState().toast(`${name} declined the call`);
  // Nobody else is here: a declined 1:1 call is over.
  if (useCalls.getState().participants.length <= 1) void leaveCall();
}

/** The ring ran out without an answer. */
function missed(name: string, video: boolean, roomId: string): void {
  dismissIncoming();
  bridge.notify({ title: name, body: video ? "Missed video call" : "Missed call", roomId });
}

export function dismissIncoming(): void {
  if (ringTimer) clearTimeout(ringTimer);
  ringTimer = null;
  stopRinging();
  useCalls.getState().set({ incoming: null });
}

/** Tell the caller we declined (MSC4310), then stop ringing. */
export async function declineIncoming(): Promise<void> {
  const ring = useCalls.getState().incoming;
  dismissIncoming();
  if (!ring || !client) return;
  await client
    .sendEvent(ring.roomId, EventType.RTCDecline as never, { "m.relates_to": { rel_type: "m.reference", event_id: ring.eventId } } as never)
    .catch(() => undefined);
}
