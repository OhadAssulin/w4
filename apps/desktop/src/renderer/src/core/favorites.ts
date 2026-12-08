// Favorites: the icons above Pinned (like Arc's), up to six in each profile:
// conversations, pinned websites and app tabs, in the order you set. w4.sidebar
// `favorites` holds that order: room ids, "app:<eventId>" and "site:<url>" (a
// website's pin is on each device, like Pinned's). A favorite is in no other part of the
// sidebar. Pure functions (unit tested).
import type { Sidebar, SidebarApp } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import { removeFromFolder } from "./folders";
import { placeAmong, sitePinKey } from "./pinned-order";
import type { RoomSummary } from "./types";

/** In one profile. */
export const MAX_FAVORITES = 6;
/** Kept in the account data, every profile's (and other devices' websites) together. */
const MAX_KEPT = 100;

export type FavoriteEntry = { key: string; kind: "room"; room: RoomSummary } | { key: string; kind: "site"; tab: OldWebTab } | { key: string; kind: "app"; app: SidebarApp };

export const isFavorite = (sidebar: Pick<Sidebar, "favorites">, key: string): boolean => (sidebar.favorites ?? []).includes(key);

/** This profile's favorites in your order (`rooms`, `sites`, `apps`: the ones here that are favorites). */
export function favoriteEntries(order: string[] = [], rooms: RoomSummary[], sites: OldWebTab[], apps: SidebarApp[] = []): FavoriteEntry[] {
  const at = new Map(order.map((k, i) => [k, i]));
  const all: FavoriteEntry[] = [
    ...rooms.map((room) => ({ key: room.roomId, kind: "room" as const, room })),
    ...sites.map((tab) => ({ key: sitePinKey(tab), kind: "site" as const, tab })),
    ...apps.map((app) => ({ key: `app:${app.eventId}`, kind: "app" as const, app })),
  ];
  return all.sort((a, b) => (at.get(a.key) ?? 0) - (at.get(b.key) ?? 0));
}

/** The grid's columns for `n` favorites, like Arc: a row of up to three, then two by two, then rows of three. */
export function favoriteColumns(n: number): number {
  if (n <= 3) return Math.max(1, n);
  return n === 4 ? 2 : 3;
}

const same = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * `key` (a room id or "site:<url>") into Favorites, next to `at` or last (`shown`: this
 * profile's favorites as shown); out of Pinned, its folder, Archived and Recent's order.
 */
export function addFavorite(sidebar: Sidebar, key: string, shown: string[] = [], at?: string, after?: boolean): Sidebar {
  const order = sidebar.favorites ?? [];
  // Last: right after this profile's, so trimming to MAX_KEPT never drops it.
  const placed = at ? placeAmong(order, key, shown, at, after) : shown.length ? placeAmong(order, key, shown, shown.at(-1), true) : [key, ...order.filter((k) => k !== key)];
  const favorites = placed.slice(0, MAX_KEPT);
  const elsewhere = sidebar.pinned.includes(key) || sidebar.archived.includes(key) || sidebar.recent?.includes(key) || sidebar.folders.some((f) => f.rooms.includes(key));
  if (same(favorites, order) && !elsewhere) return sidebar;
  const out: Sidebar = {
    ...sidebar,
    favorites,
    pinned: sidebar.pinned.filter((k) => k !== key),
    archived: sidebar.archived.filter((k) => k !== key),
    ...(sidebar.recent?.includes(key) ? { recent: sidebar.recent.filter((k) => k !== key) } : {}),
  };
  return removeFromFolder(out, key);
}

/** Out of Favorites (where it goes is the caller's); the same sidebar if it wasn't one. */
export function removeFavorite(sidebar: Sidebar, key: string): Sidebar {
  return isFavorite(sidebar, key) ? { ...sidebar, favorites: (sidebar.favorites ?? []).filter((k) => k !== key) } : sidebar;
}

/** Out of Favorites, first in Pinned (`shownPinned`: Pinned's keys as shown). */
export function favoriteToPinned(sidebar: Sidebar, key: string, shownPinned: string[]): Sidebar {
  const out = removeFavorite(sidebar, key);
  return { ...out, pinned: placeAmong(out.pinned, key, shownPinned, shownPinned[0], false) };
}
