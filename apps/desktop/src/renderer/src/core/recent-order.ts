// Recent in the order you set by dragging (w4.sidebar `recent`): what you placed
// keeps its place; what's new (never placed, or a conversation with activity since
// you last set the order, `recentAt`) shows above it, latest first, like WhatsApp.
// Without an order: conversations by their latest message, websites by when you
// opened them, so clicking a website never moves it. Pure (unit tested).
import { placeAmong } from "./pinned-order";

export const tabRecentKey = (id: number) => `tab:${id}`;

/**
 * `entries` are by latest activity; with an order, the placed ones go below the new ones, in
 * that order. `isNew`: placed, but new again (a conversation with a message since).
 */
export function orderRecent<T>(entries: T[], keyOf: (e: T) => string, order: string[] | undefined, isNew: (e: T) => boolean = () => false): T[] {
  if (!order?.length) return entries;
  const at = new Map(order.map((k, i) => [k, i]));
  const isPlaced = (e: T) => at.has(keyOf(e)) && !isNew(e);
  const fresh = entries.filter((e) => !isPlaced(e));
  const placed = entries.filter(isPlaced).sort((a, b) => (at.get(keyOf(a)) ?? 0) - (at.get(keyOf(b)) ?? 0));
  return [...fresh, ...placed];
}

/** Recent's order with `key` placed next to `at` (see placeAmong), kept to the most recent 500. */
export const placeRecent = (order: string[] | undefined, key: string, shown: string[], at?: string, after?: boolean): string[] =>
  placeAmong(order, key, shown, at, after).slice(0, 500);

export type RecentEntry<R, T, A = never> = { key: string; kind: "room"; room: R } | { key: string; kind: "site"; tab: T } | { key: string; kind: "app"; app: A };

/**
 * Recent as the sidebar shows it: conversations (latest message) and a device's open websites
 * (when opened), then your order. `since` (w4.sidebar `recentAt`): when you set that order; a
 * conversation with activity after it is back at the top. Missing: none is.
 */
export function recentEntries<R extends { roomId: string; lastTs: number }, T extends { id: number; openedAt: number }, A extends { eventId: string; openedAt: number } = never>(
  rooms: R[],
  tabs: T[],
  order: string[] | undefined,
  since?: number,
  apps: A[] = [],
): RecentEntry<R, T, A>[] {
  // App tabs, like websites, by when you added them: opening one never moves it.
  const entries: (RecentEntry<R, T, A> & { ts: number })[] = [
    ...rooms.map((room) => ({ key: room.roomId, kind: "room" as const, room, ts: room.lastTs })),
    ...tabs.map((tab) => ({ key: tabRecentKey(tab.id), kind: "site" as const, tab, ts: tab.openedAt })),
    ...apps.map((app) => ({ key: `app:${app.eventId}`, kind: "app" as const, app, ts: app.openedAt })),
  ].sort((a, b) => b.ts - a.ts);
  return orderRecent(entries, (e) => e.key, order, (e) => since !== undefined && e.kind === "room" && e.ts > since);
}
