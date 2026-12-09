// Everything open in a profile's list, as the phone's tab switcher shows it: its
// conversations (in Favorites, Pinned, folders and Recent; not invites or the
// archive), websites and app tabs, each once, the one you used last first. What
// you've never opened on this device goes after, by its latest activity. Pure.
import type { SidebarApp } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import type { FolderSection } from "./room-model";
import type { SidebarLists } from "./sidebar-lists";
import type { RoomSummary } from "./types";

export type OpenTab =
  | { key: string; kind: "room"; room: RoomSummary }
  | { key: string; kind: "site"; tab: OldWebTab }
  | { key: string; kind: "app"; app: SidebarApp };

type Entry = SidebarLists["recent"][number] | SidebarLists["pinned"][number];

function* tabsOf(e: Entry): Generator<OpenTab> {
  if (e.kind === "room") yield { key: e.room.roomId, kind: "room", room: e.room };
  else if (e.kind === "site") yield { key: `site:${e.tab.id}`, kind: "site", tab: e.tab };
  else if (e.kind === "app") yield { key: `app:${e.app.eventId}`, kind: "app", app: e.app };
  else for (const room of e.section.rooms) yield { key: room.roomId, kind: "room", room };
}

/** When it was last on screen: yours on this device (`usedAt`), or for websites and app tabs, theirs. */
export function usedAtOf(t: OpenTab, usedAt: (key: string) => number): number {
  const mine = usedAt(t.key);
  if (t.kind === "site") return Math.max(mine, t.tab.lastActiveAt);
  if (t.kind === "app") return Math.max(mine, t.app.lastActiveAt);
  return mine;
}

/** Its latest activity: a conversation's latest message, when a website or an app tab was opened. */
const activityOf = (t: OpenTab): number => (t.kind === "room" ? t.room.lastTs : t.kind === "site" ? t.tab.openedAt : t.app.openedAt);

export function openTabs(lists: SidebarLists, folders: FolderSection[], usedAt: (key: string) => number): OpenTab[] {
  const seen = new Set<string>();
  const all: OpenTab[] = [];
  const add = (t: OpenTab) => {
    if (seen.has(t.key)) return;
    seen.add(t.key);
    all.push(t);
  };
  for (const e of [...lists.favorites, ...lists.pinned]) for (const t of tabsOf(e)) add(t);
  for (const f of folders) for (const room of f.rooms) add({ key: room.roomId, kind: "room", room });
  for (const e of lists.recent) for (const t of tabsOf(e)) add(t);
  const at = new Map(all.map((t) => [t.key, usedAtOf(t, usedAt)]));
  return all.sort((a, b) => (at.get(b.key) ?? 0) - (at.get(a.key) ?? 0) || activityOf(b) - activityOf(a));
}
