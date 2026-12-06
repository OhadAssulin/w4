// Recent in the order you set by dragging (w4.sidebar `recent`): what you placed
// keeps its place; what's new (never placed) shows above it, latest first.
// Without an order, everything is by latest activity. Pure (unit tested).
import { place } from "./pinned-order";

export const tabRecentKey = (id: number) => `tab:${id}`;

/** `entries` are by latest activity; with an order, the placed ones go below the new ones, in that order. */
export function orderRecent<T>(entries: T[], keyOf: (e: T) => string, order: string[] | undefined): T[] {
  if (!order?.length) return entries;
  const at = new Map(order.map((k, i) => [k, i]));
  const fresh = entries.filter((e) => !at.has(keyOf(e)));
  const placed = entries.filter((e) => at.has(keyOf(e))).sort((a, b) => (at.get(keyOf(a)) ?? 0) - (at.get(keyOf(b)) ?? 0));
  return [...fresh, ...placed];
}

/**
 * The order with `key` placed next to `at`, starting from Recent as it shows now
 * (`shown`, so everything there takes its current place); other profiles' entries
 * stay, out of sight. Kept to the most recent 500.
 */
export function placeRecent(order: string[] | undefined, key: string, shown: string[], at?: string, after?: boolean): string[] {
  const rest = (order ?? []).filter((k) => !shown.includes(k));
  return place([...shown, ...rest], key, at, after).slice(0, 500);
}

/** Recent's keys as the sidebar shows them: conversations and a device's open websites, by activity, then your order. */
export function recentKeys(rooms: { roomId: string; lastTs: number }[], tabs: { id: number; lastActiveAt: number }[], order: string[] | undefined): string[] {
  const entries = [...rooms.map((r) => ({ key: r.roomId, ts: r.lastTs })), ...tabs.map((t) => ({ key: tabRecentKey(t.id), ts: t.lastActiveAt }))].sort((a, b) => b.ts - a.ts);
  return orderRecent(entries, (e) => e.key, order).map((e) => e.key);
}
