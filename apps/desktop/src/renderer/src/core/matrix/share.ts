// Structural sharing for the plain data the adapters build: keep the previous
// object wherever the rebuilt one has the same contents, so memo'd rows (and
// selectors) see the same reference and skip the render.
import type { RoomTimeline, TimelineItem } from "../types";

function isPlain(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * `next`, reusing `prev` (or its parts) wherever the contents are equal (same
 * keys in the same order, same values). Arrays and plain objects are compared
 * deeply; anything else is taken from `next` unless it's the same value.
 */
export function share<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (Array.isArray(prev) && Array.isArray(next)) return shareArray(prev, next) as T;
  if (isPlain(prev) && isPlain(next)) return shareObject(prev, next) as T;
  return next;
}

function shareArray(prev: unknown[], next: unknown[]): unknown[] {
  let same = prev.length === next.length;
  const out = next.map((v, i) => {
    const s = i < prev.length ? share(prev[i], v) : v;
    if (s !== prev[i]) same = false;
    return s;
  });
  return same ? prev : out;
}

function shareObject(prev: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  // An own "__proto__" key (it can come from JSON) can't be copied by assignment: keep `next` as is.
  if (nextKeys.includes("__proto__")) return next;
  let same = prevKeys.length === nextKeys.length;
  const out = Object.create(Object.getPrototypeOf(next) as object | null) as Record<string, unknown>;
  nextKeys.forEach((k, i) => {
    const s = share(prev[k], next[k]);
    if (prevKeys[i] !== k || s !== prev[k]) same = false;
    out[k] = s;
  });
  return same ? prev : out;
}

/** `next`, with each item kept from `prev` (matched by `key`) when its contents are unchanged. Always a new array. */
export function shareByKey<T extends { key: string }>(prev: readonly T[] | undefined, next: T[]): T[] {
  if (!prev?.length) return next;
  const old = new Map(prev.map((item) => [item.key, item]));
  return next.map((item) => {
    const before = old.get(item.key);
    return before ? share(before, item) : item;
  });
}

/**
 * A rebuilt timeline, sharing what didn't change with the one before. `items` and
 * each thread's list stay new arrays (the timeline scrolls when it gets a new list).
 */
export function shareTimeline(prev: RoomTimeline | undefined, next: RoomTimeline): RoomTimeline {
  if (!prev) return next;
  const threads: Record<string, TimelineItem[]> = {};
  for (const [root, list] of Object.entries(next.threads)) threads[root] = shareByKey(prev.threads[root], list);
  return {
    ...next,
    items: shareByKey(prev.items, next.items),
    threads,
    appStates: share(prev.appStates, next.appStates),
    mandates: share(prev.mandates, next.mandates),
    spends: share(prev.spends, next.spends),
    agentModes: share(prev.agentModes, next.agentModes),
    agentCapabilities: share(prev.agentCapabilities, next.agentCapabilities),
    sites: share(prev.sites, next.sites),
  };
}
