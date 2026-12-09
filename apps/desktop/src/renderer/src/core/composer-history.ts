// What you sent in each conversation, on this device: ↑ and ↓ in the composer
// bring back your last 50 messages there, like a shell's history (↓ past the
// newest gives back what you were typing). Kept in localStorage for the
// conversations you wrote in most recently, and forgotten when you sign out.
import type { AtCandidate } from "./at-menu";

const KEY = "w4.composerHistory";
export const HISTORY_MAX = 50;
const MAX_ROOMS = 200;

/** A message you sent: its text, and the people, apps and ability it named with @ (to put them back). */
export interface SentEntry {
  text: string;
  mentions?: AtCandidate[];
}

type Saved = Record<string, { at: number; sent: SentEntry[] }>;

let cache: Saved | null = null;

const isEntry = (e: unknown): e is SentEntry => Boolean(e && typeof e === "object" && typeof (e as SentEntry).text === "string");

function load(): Saved {
  if (cache) return cache;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const rooms = v && typeof v === "object" ? Object.entries(v as Record<string, { at?: unknown; sent?: unknown }>) : [];
    cache = Object.fromEntries(
      rooms.filter(([, r]) => r && typeof r.at === "number" && Array.isArray(r.sent)).map(([id, r]) => [id, { at: r.at as number, sent: (r.sent as unknown[]).filter(isEntry) }]),
    );
  } catch {
    cache = {};
  }
  return cache;
}

/** Pure: the list with `entry` as the newest. The same text sent again moves to the end; at most `max`. */
export function withSent(list: SentEntry[], entry: SentEntry, max = HISTORY_MAX): SentEntry[] {
  return [...list.filter((e) => e.text !== entry.text), entry].slice(-max);
}

/** Pure: keeps the `max` conversations written in most recently. */
export function newestRooms(all: Saved, max = MAX_ROOMS): Saved {
  const rooms = Object.entries(all);
  return rooms.length <= max ? all : Object.fromEntries(rooms.sort((a, b) => b[1].at - a[1].at).slice(0, max));
}

/** Remembers a message you sent in `roomId`. */
export function rememberSent(roomId: string, entry: SentEntry, at = Date.now()): void {
  const text = entry.text.trim();
  if (!text) return;
  const all = load();
  const kept: SentEntry = { text, ...(entry.mentions?.length ? { mentions: entry.mentions } : {}) };
  cache = newestRooms({ ...all, [roomId]: { at, sent: withSent(all[roomId]?.sent ?? [], kept) } });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage full: the history stays for this session.
  }
}

/** What you sent in `roomId`, oldest first. */
export const sentIn = (roomId: string): SentEntry[] => load()[roomId]?.sent ?? [];

/** Signing out: nothing you sent stays on the device. */
export function forgetSent(): void {
  cache = {};
  localStorage.removeItem(KEY);
}

/**
 * Pure: where ↑ ("up": older) or ↓ ("down": newer) goes from `index` in a history
 * of `length` entries. null is the text you were typing. undefined: nowhere to go
 * (the key moves the caret as usual).
 */
export function stepHistory(length: number, index: number | null, dir: "up" | "down"): number | null | undefined {
  if (dir === "up") {
    if (!length || index === 0) return undefined;
    return index === null ? length - 1 : index - 1;
  }
  if (index === null) return undefined;
  return index >= length - 1 ? null : index + 1;
}

/** Pure: whether ↑ / ↓ belongs to the history: nothing selected, and the caret on the first / last line. */
export function atHistoryEdge(value: string, start: number, end: number, dir: "up" | "down"): boolean {
  if (start !== end) return false;
  return dir === "up" ? !value.slice(0, start).includes("\n") : !value.slice(end).includes("\n");
}
