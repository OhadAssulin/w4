// Pinned, in the order you set: conversations, folders, websites and app tabs mixed.
// w4.sidebar `pinned` holds that order: room ids, "folder:<id>", "app:<eventId>"
// and "site:<url>" (websites keep their pin on each device, and their place here).
// Pure functions (unit tested).
import type { Sidebar, SidebarApp, SidebarFolder } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import type { FolderSection } from "./room-model";
import type { RoomSummary } from "./types";

export const folderPinKey = (id: string) => `folder:${id}`;
export const sitePinKey = (tab: Pick<OldWebTab, "url" | "pinnedUrl">) => `site:${tab.pinnedUrl ?? tab.url}`;

export type PinnedEntry =
  | { key: string; kind: "room"; room: RoomSummary }
  | { key: string; kind: "site"; tab: OldWebTab }
  | { key: string; kind: "app"; app: SidebarApp }
  | { key: string; kind: "folder"; section: FolderSection };

/** Is this folder in Pinned? (`pinned` on it, or its place in the pinned order.) */
export function isFolderPinned(sidebar: Pick<Sidebar, "pinned">, folder: Pick<SidebarFolder, "id" | "pinned">): boolean {
  return folder.pinned === true || sidebar.pinned.includes(folderPinKey(folder.id));
}

/** Pinned things in your order; ones not placed yet come after, conversations, then websites, app tabs, then folders. */
export function pinnedEntries(order: string[], rooms: RoomSummary[], sites: OldWebTab[], folders: FolderSection[], apps: SidebarApp[] = []): PinnedEntry[] {
  const all: PinnedEntry[] = [
    ...rooms.map((room) => ({ key: room.roomId, kind: "room" as const, room })),
    ...sites.map((tab) => ({ key: sitePinKey(tab), kind: "site" as const, tab })),
    ...apps.map((app) => ({ key: `app:${app.eventId}`, kind: "app" as const, app })),
    ...folders.map((section) => ({ key: folderPinKey(section.folder.id), kind: "folder" as const, section })),
  ];
  const at = new Map(order.map((k, i) => [k, i]));
  return all
    .map((entry, i) => ({ entry, rank: at.get(entry.key) ?? order.length + i }))
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.entry);
}

/** `key` moved next to `at` (before it, or after), or to the end. */
export function place(list: string[], key: string, at?: string, after?: boolean): string[] {
  if (at === key) return list;
  const rest = list.filter((x) => x !== key);
  const i = at ? rest.indexOf(at) : -1;
  if (i < 0) return [...rest, key];
  rest.splice(after ? i + 1 : i, 0, key);
  return rest;
}

/**
 * An order (Pinned's, Recent's) with `key` placed next to `at`. `shown`: the list as
 * the sidebar shows it now (so things never placed keep where they appear); what
 * other profiles placed stays in the order, out of sight.
 */
export function placeAmong(order: string[] = [], key: string, shown: string[], at?: string, after?: boolean): string[] {
  return place([...shown, ...order.filter((k) => !shown.includes(k))], key, at, after);
}
