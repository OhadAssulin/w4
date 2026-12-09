// When you last had each tab on screen (a conversation, an app tab, a website), on
// this device: the phone's tab switcher puts the one you used last first. Kept in
// localStorage, the most recent few hundred.
import type { View } from "@/stores/ui";

const KEY = "w4.lastUsed";
const MAX = 300;

let used: Record<string, number> | null = null;

function load(): Record<string, number> {
  if (used) return used;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    used = v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === "number")) : {};
  } catch {
    used = {};
  }
  return used;
}

/** The switcher's key for what's on screen (null: the list, the store, settings…). `site`: the website showing. */
export function usageKey(view: View, site: number | null): string | null {
  if (view.type === "room") return view.roomId;
  if (view.type === "app") return `app:${view.eventId}`;
  if (view.type === "oldweb" && site !== null) return `site:${site}`;
  return null;
}

/** Keeps the newest `max`. Pure. */
export function withUse(all: Record<string, number>, key: string, at: number, max = MAX): Record<string, number> {
  const rest = Object.entries(all).filter(([k]) => k !== key);
  const kept = rest.length >= max ? rest.sort((a, b) => b[1] - a[1]).slice(0, max - 1) : rest;
  return { ...Object.fromEntries(kept), [key]: at };
}

export function markUsed(key: string, at = Date.now()): void {
  used = withUse(load(), key, at);
  localStorage.setItem(KEY, JSON.stringify(used));
}

/** When `key` was last on screen here (0: never). */
export const lastUsed = (key: string): number => load()[key] ?? 0;
