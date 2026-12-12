// Where W4 opens: the conversation you left open in this profile (remembered on this device).
// The room list comes in twice at launch: this device's copy first (which can be a few minutes
// old), then the server's. Where to land is decided as it does, not from the first copy alone.
import { buildSections } from "./room-model";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

export const lastRoomKey = (profile: string) => `w4.lastRoom.${profile}`;
/** Older builds kept one last conversation for all profiles. */
const LEGACY_LAST_ROOM = "w4.lastRoom";

/** Remembers the conversation you had open in each profile (Shell calls it). */
export function rememberRoom(profile: string, roomId: string): void {
  localStorage.setItem(LEGACY_LAST_ROOM, roomId);
  localStorage.setItem(lastRoomKey(profile), roomId);
}

/**
 * Where to land on launch: the conversation you left open in this profile (or, from older builds, anywhere),
 * else its first pinned or most recent one. Before the server's list is in (`live` false), the one you left
 * may just not be in this device's copy yet: none then.
 */
export function launchRoom(workspace: string, live = true): string | undefined {
  const { rooms, sidebar } = useRooms.getState();
  const last = localStorage.getItem(lastRoomKey(workspace)) ?? localStorage.getItem(LEGACY_LAST_ROOM);
  if (last && rooms[last]?.workspace === workspace) return last;
  if (last && !rooms[last] && !live) return undefined;
  const s = buildSections(Object.values(rooms), sidebar, workspace);
  return s.pinned[0]?.roomId ?? s.recent[0]?.roomId;
}

/**
 * On launch, pick up where you left off: the conversation you left open as soon as it's in the room list,
 * else the most recent one once the server's list is. Unless you've gone somewhere first. Returns a stop.
 */
export function openLastRoom(): () => void {
  const settled = (): boolean => {
    const { loaded, live } = useRooms.getState();
    if (!loaded) return false;
    const ui = useUi.getState();
    const target = launchRoom(ui.workspace, live);
    if (target) ui.go({ type: "room", roomId: target });
    return Boolean(target) || live;
  };
  if (useUi.getState().view.type !== "home" || settled()) return () => undefined;
  const stopRooms = useRooms.subscribe(() => {
    if (settled()) stop();
  });
  // Somewhere else already (you clicked, or a link took you): that's where you are.
  const stopUi = useUi.subscribe((s, p) => {
    if (s.view !== p.view) stop();
  });
  function stop() {
    stopRooms();
    stopUi();
  }
  return stop;
}
