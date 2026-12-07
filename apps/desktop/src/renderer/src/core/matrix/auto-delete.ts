// Auto-delete while W4 runs (Settings → Conversations): you leave and forget
// the conversations quiet-rooms.ts picks, like Delete. It first runs after the
// first live sync (the cached one at start can be days behind, and a
// conversation with new messages would look quiet), then every hour. Your
// go-to agent's chat and the conversation you have open always stay.
import type { MatrixClient } from "matrix-js-sdk";
import { saveConversationPrefs, useConversationPrefs } from "../conversation-prefs";
import { quietRooms } from "../quiet-rooms";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { activeRoomId, useUi } from "@/stores/ui";
import { mx } from "./client";
import { leave } from "./rooms-admin";

const EVERY_MS = 60 * 60 * 1000;
const plural = (n: number) => (n === 1 ? "1 conversation" : `${n} conversations`);

let sweeping = false;

/** Deletes what's quiet at `now`; resolves with the conversations deleted. */
async function sweep(c: MatrixClient, now = Date.now()): Promise<string[]> {
  const { prefs } = useConversationPrefs.getState();
  if (!prefs.autoDelete || sweeping) return [];
  // Never started (a new account, or from before this setting): its clock starts now.
  if (prefs.deleteSince === undefined) {
    await saveConversationPrefs({ deleteSince: Date.now() }).catch(() => undefined);
    return [];
  }
  const rooms = c
    .getRooms()
    .filter((r) => r.getMyMembership() === "join")
    .map((r) => ({ roomId: r.roomId, lastActive: r.getLastActiveTimestamp() }));
  const keep = new Set([useSession.getState().me?.personalAgentRoomId, activeRoomId(useUi.getState().view)].filter((id): id is string => Boolean(id)));
  const ids = quietRooms(rooms, useRooms.getState().sidebar, prefs, now, keep);
  if (!ids.length) return [];
  sweeping = true;
  const deleted: string[] = [];
  try {
    // One at a time: there's no hurry, and many at once can hit the server's rate limit.
    for (const id of ids) await leave(id).then(() => deleted.push(id), () => undefined);
  } finally {
    sweeping = false;
  }
  if (deleted.length) useUi.getState().toast(`Deleted ${plural(deleted.length)} not active in ${prefs.deleteAfterDays} days`);
  return deleted;
}

/** The screenshot harness: auto-delete as if it were `now`. */
export const runAutoDelete = (now: number): Promise<string[]> => sweep(mx(), now);

/** Engine: once the first live sync is in. Returns the stop. */
export function startAutoDelete(c: MatrixClient): () => void {
  void sweep(c);
  const timer = setInterval(() => void sweep(c), EVERY_MS);
  return () => clearInterval(timer);
}
