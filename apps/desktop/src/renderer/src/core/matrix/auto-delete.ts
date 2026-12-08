// Auto-delete while W4 runs (Settings → Conversations): you leave and forget
// the chats quiet-rooms.ts picks, like Delete, this device closes the open
// websites quiet-sites.ts picks, and the app tabs sidebar-apps.ts picks close. It first runs after the first live sync (the
// cached one at start can be days behind, and a conversation with new messages
// would look quiet), then every hour. Your go-to agent's chat, the conversation
// you have open and the website or app you're on always stay.
import type { ConversationPrefs } from "@w4/events";
import type { MatrixClient } from "matrix-js-sdk";
import { bridge } from "../config";
import { saveConversationPrefs, useConversationPrefs } from "../conversation-prefs";
import { quietRooms } from "../quiet-rooms";
import { quietSites } from "../quiet-sites";
import { findApp, quietApps } from "../sidebar-apps";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { activeRoomId, useUi } from "@/stores/ui";
import { mx } from "./client";
import { leave } from "./rooms-admin";
import { sidebarActions } from "./sidebar";

const EVERY_MS = 60 * 60 * 1000;
const plural = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);

let sweeping = false;

/** A clock never started (a new account, or from before its setting): it starts now (true: one was). */
async function startClocks(prefs: ConversationPrefs): Promise<boolean> {
  const patch: Partial<ConversationPrefs> = {
    ...(prefs.autoDelete && prefs.deleteSince === undefined ? { deleteSince: Date.now() } : {}),
    ...(prefs.autoDeleteSites && prefs.deleteSitesSince === undefined ? { deleteSitesSince: Date.now() } : {}),
    ...(prefs.autoDeleteApps && prefs.deleteAppsSince === undefined ? { deleteAppsSince: Date.now() } : {}),
  };
  if (!Object.keys(patch).length) return false;
  await saveConversationPrefs(patch).catch(() => undefined);
  return true;
}

/** Leaves the quiet chats at `now`; resolves with the ones deleted. */
async function sweepRooms(c: MatrixClient, prefs: ConversationPrefs, now: number): Promise<string[]> {
  const rooms = c
    .getRooms()
    .filter((r) => r.getMyMembership() === "join")
    .map((r) => ({ roomId: r.roomId, lastActive: r.getLastActiveTimestamp() }));
  const keep = new Set([useSession.getState().me?.personalAgentRoomId, activeRoomId(useUi.getState().view)].filter((id): id is string => Boolean(id)));
  const ids = quietRooms(rooms, useRooms.getState().sidebar, prefs, now, keep);
  const deleted: string[] = [];
  // One at a time: there's no hurry, and many at once can hit the server's rate limit.
  for (const id of ids) await leave(id).then(() => deleted.push(id), () => undefined);
  if (deleted.length) useUi.getState().toast(`Deleted ${plural(deleted.length, "conversation")} not active in ${prefs.deleteAfterDays} days`);
  return deleted;
}

/** Closes this device's quiet websites at `now`; returns their titles. */
function sweepSites(prefs: ConversationPrefs, now: number): string[] {
  const { tabs, activeId, loaded } = useOldWeb.getState();
  if (!loaded) return [];
  const showing = useUi.getState().view.type === "oldweb" && activeId !== null;
  const ids = new Set(quietSites(tabs, prefs, now, new Set(showing ? [activeId] : [])));
  const closing = tabs.filter((t) => ids.has(t.id));
  for (const t of closing) bridge.oldWeb.close(t.id);
  if (closing.length) useUi.getState().toast(`Closed ${plural(closing.length, "website")} not used in ${prefs.deleteSitesAfterDays} days`);
  return closing.map((t) => t.title || t.url);
}

/** Closes the quiet app tabs at `now` (the apps stay in their conversations); returns their titles. */
async function sweepApps(prefs: ConversationPrefs, now: number): Promise<string[]> {
  const { view } = useUi.getState();
  const { sidebar } = useRooms.getState();
  const keys = quietApps(sidebar, prefs, now, new Set(view.type === "app" ? [`app:${view.eventId}`] : []));
  if (!keys.length) return [];
  const titles = keys.map((k) => findApp(sidebar, k.slice(4))?.title ?? k);
  await sidebarActions.closeApps(keys).catch(() => undefined);
  useUi.getState().toast(`Closed ${plural(keys.length, "app tab")} not used in ${prefs.deleteAppsAfterDays} days`);
  return titles;
}

interface Swept {
  rooms: string[];
  sites: string[];
  apps: string[];
}

/** Deletes what's quiet at `now`; resolves with the chats deleted, and the websites and app tabs closed. */
async function sweep(c: MatrixClient, now = Date.now()): Promise<Swept> {
  const { prefs } = useConversationPrefs.getState();
  if (sweeping || (await startClocks(prefs))) return { rooms: [], sites: [], apps: [] };
  sweeping = true;
  try {
    const sites = prefs.autoDeleteSites ? sweepSites(prefs, now) : [];
    const apps = prefs.autoDeleteApps ? await sweepApps(prefs, now) : [];
    const rooms = prefs.autoDelete ? await sweepRooms(c, prefs, now) : [];
    return { rooms, sites, apps };
  } finally {
    sweeping = false;
  }
}

/** The screenshot harness: auto-delete as if it were `now`. */
export const runAutoDelete = (now: number): Promise<Swept> => sweep(mx(), now);

/** Engine: once the first live sync is in. Returns the stop. */
export function startAutoDelete(c: MatrixClient): () => void {
  void sweep(c);
  const timer = setInterval(() => void sweep(c), EVERY_MS);
  return () => clearInterval(timer);
}
