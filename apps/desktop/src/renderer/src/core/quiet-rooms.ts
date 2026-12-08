// Which conversations auto-delete removes (Settings → Conversations): the ones
// outside Pinned and Favorites (a pinned folder's count as pinned) with no activity for the
// days you chose. Its clock starts when auto-delete does (`deleteSince`), so
// turning it on never deletes anything at once. Pure (unit tested).
import type { ConversationPrefs, Sidebar } from "@w4/events";
import { isFolderPinned } from "./pinned-order";

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface RoomActivity {
  roomId: string;
  /** Its latest event (ms since epoch); 0 or less: unknown, so it stays. */
  lastActive: number;
}

/** The conversations to delete now; never those in `keep`. */
export function quietRooms(
  rooms: RoomActivity[],
  sidebar: Pick<Sidebar, "pinned" | "folders" | "favorites">,
  prefs: ConversationPrefs,
  now: number,
  keep: ReadonlySet<string> = new Set(),
): string[] {
  if (!prefs.autoDelete || prefs.deleteSince === undefined) return [];
  const cutoff = now - prefs.deleteAfterDays * DAY_MS;
  if (prefs.deleteSince > cutoff) return [];
  const pinned = new Set([...sidebar.pinned, ...(sidebar.favorites ?? []), ...sidebar.folders.filter((f) => isFolderPinned(sidebar, f)).flatMap((f) => f.rooms)]);
  return rooms.filter((r) => r.lastActive > 0 && r.lastActive <= cutoff && !pinned.has(r.roomId) && !keep.has(r.roomId)).map((r) => r.roomId);
}
