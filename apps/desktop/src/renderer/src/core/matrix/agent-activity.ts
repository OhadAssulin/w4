// Live agent activity ("Searching the web…"), shown in the typing bubble.
// Agents send it as a to-device message carrying a room event encrypted with
// the room's Megolm session; we decrypt it like any room event, so the server
// never sees it and it never lands in the room's history.
import { AgentActivity, AgentActivityEnvelope, W4 } from "@w4/events";
import { MatrixEvent, type MatrixClient } from "matrix-js-sdk";
import { create } from "zustand";
import { isAgent } from "../identity";

/** Older than this, an activity is stale (the agent probably moved on). */
const STALE_MS = 45_000;

interface ActivityState {
  /** roomId → agent userId → latest activity. */
  byRoom: Record<string, Record<string, AgentActivity & { receivedAt: number }>>;
}

export const useAgentActivity = create<ActivityState>(() => ({ byRoom: {} }));

export function clearActivity(roomId: string, userId: string): void {
  const { byRoom } = useAgentActivity.getState();
  if (!byRoom[roomId]?.[userId]) return;
  const room = { ...byRoom[roomId] };
  delete room[userId];
  useAgentActivity.setState({ byRoom: { ...byRoom, [roomId]: room } });
}

/** The current activity of `userId` in `roomId`, if fresh. */
export function activityOf(state: ActivityState, roomId: string, userId: string): AgentActivity | null {
  const a = state.byRoom[roomId]?.[userId];
  return a && a.label && Date.now() - a.receivedAt < STALE_MS ? a : null;
}

let seq = 0;

export async function onActivityToDevice(c: MatrixClient, ev: MatrixEvent): Promise<void> {
  if (ev.getType() !== W4.AGENT_ACTIVITY) return;
  const sender = ev.getSender() ?? "";
  const envelope = AgentActivityEnvelope.safeParse(ev.getContent());
  if (!envelope.success || !isAgent(sender)) return;
  const room = c.getRoom(envelope.data.room_id);
  if (room?.getMember(sender)?.membership !== "join") return;
  // Decrypt as if it were a room event: same session, same keys, same checks.
  const wrapped = new MatrixEvent({
    type: "m.room.encrypted",
    room_id: envelope.data.room_id,
    sender,
    event_id: `$w4activity.${Date.now()}.${seq++}`,
    origin_server_ts: Date.now(),
    content: envelope.data.encrypted,
  });
  await c.decryptEventIfNeeded(wrapped);
  if (wrapped.isDecryptionFailure() || wrapped.getType() !== W4.ACTIVITY) return;
  const activity = AgentActivity.safeParse(wrapped.getContent());
  if (!activity.success) return;
  const { byRoom } = useAgentActivity.getState();
  const roomId = envelope.data.room_id;
  const prev = byRoom[roomId]?.[sender];
  if (prev && prev.ts > activity.data.ts) return; // out of order
  useAgentActivity.setState({ byRoom: { ...byRoom, [roomId]: { ...byRoom[roomId], [sender]: { ...activity.data, receivedAt: Date.now() } } } });
}
