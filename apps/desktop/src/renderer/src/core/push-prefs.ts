// Settings → Notifications for the main process (macOS), which shows the server's
// notifications while the UI isn't running: W4 kept in the menu bar after you quit.
// Sent whenever they change, with which conversations are muted and what kind each is.
import type { PushPrefsSnapshot } from "../../../shared/ipc";
import { useRooms } from "@/stores/rooms";
import { bridge } from "./config";
import { usePreferences, type NotifyPrefs } from "./preferences";
import type { RoomSummary } from "./types";

/** The most recent conversations the snapshot covers (others notify as their name suggests). */
const MAX_ROOMS = 2000;
const DEBOUNCE_MS = 1000;

/** Pure: what the main process keeps. */
export function pushSnapshot(n: NotifyPrefs, rooms: RoomSummary[]): PushPrefsSnapshot {
  const joined = rooms
    .filter((r) => r.membership === "join")
    .sort((a, b) => b.lastTs - a.lastTs)
    .slice(0, MAX_ROOMS);
  return {
    enabled: n.enabled,
    preview: n.preview,
    sound: n.sound,
    direct: n.direct,
    groups: n.groups,
    agents: n.agents,
    pausedUntil: n.pausedUntil,
    keepNotifying: n.keepNotifying,
    muted: joined.filter((r) => r.muted).map((r) => r.roomId),
    kinds: Object.fromEntries(joined.map((r) => [r.roomId, r.kind])),
  };
}

export function wirePushPrefs(): () => void {
  const push = bridge.push;
  if (!push) return () => undefined;
  let last = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    const snapshot = pushSnapshot(usePreferences.getState().notify, Object.values(useRooms.getState().rooms));
    const json = JSON.stringify(snapshot);
    if (json === last) return;
    last = json;
    push.setPrefs(snapshot);
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(send, DEBOUNCE_MS);
  };
  send();
  const offPrefs = usePreferences.subscribe(later);
  const offRooms = useRooms.subscribe((s, p) => s.rooms !== p.rooms && later());
  return () => {
    offPrefs();
    offRooms();
    clearTimeout(timer);
  };
}
