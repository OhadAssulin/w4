// Timeline presentation model: day separators, header grouping, suggestions,
// shared app state and budgets. Pure functions (unit tested).
import type { AppUpdate, Mandate, Spend, Suggestion } from "@w4/events";
import { remainingBudget } from "@w4/events";
import { dayLabel, sameDay } from "./format";
import type { AppState, TimelineItem } from "./types";

export type TimelineRow =
  | { type: "day"; key: string; label: string }
  | { type: "item"; key: string; item: TimelineItem; showHeader: boolean };

const GROUP_WINDOW = 5 * 60_000;

function isBubble(item: TimelineItem): boolean {
  return item.kind === "message" || item.kind === "app" || item.kind === "undecryptable";
}

/**
 * Adds day separators and decides which items show the avatar/name header.
 * A header is shown when the sender changes, the kind changes (text → app card),
 * more than 5 minutes passed, or after a system line.
 */
export function buildRows(items: TimelineItem[], now = Date.now()): TimelineRow[] {
  const rows: TimelineRow[] = [];
  let prev: TimelineItem | null = null;
  for (const item of items) {
    if (!prev || !sameDay(prev.ts, item.ts)) {
      rows.push({ type: "day", key: `day-${item.key}`, label: dayLabel(item.ts, now) });
      prev = null;
    }
    const continues =
      prev !== null &&
      isBubble(prev) &&
      isBubble(item) &&
      prev.senderId === item.senderId &&
      prev.kind === item.kind &&
      item.ts - prev.ts < GROUP_WINDOW;
    rows.push({ type: "item", key: item.key, item, showHeader: !continues });
    prev = item;
  }
  return rows;
}

/** Quick replies from the latest agent message, unless a person has spoken since. */
export function latestSuggestions(items: TimelineItem[]): { suggestions: Suggestion[]; from: string } | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (!item || (item.kind !== "message" && item.kind !== "app")) continue;
    if (!item.isAgent) return null;
    if (item.suggestions.length > 0) return { suggestions: item.suggestions, from: item.senderId };
  }
  return null;
}

/** Keeps the newest version of each app's shared state. */
export function reduceAppStates(updates: AppUpdate[], initial: Record<string, AppState> = {}): Record<string, AppState> {
  const out: Record<string, AppState> = { ...initial };
  for (const u of updates) {
    const current = out[u.appEventId];
    if (!current || u.version > current.version) out[u.appEventId] = { version: u.version, result: u.result };
  }
  return out;
}

export interface Budget {
  limit: number;
  used: number;
  remaining: number;
  currency: string;
  /** 0..1 share of the limit already used. */
  fraction: number;
}

export function budgetFor(mandate: Mandate, spends: Spend[], now = Date.now()): Budget {
  const remaining = remainingBudget(mandate, spends, now);
  const limit = mandate.limit.amount;
  const used = Math.max(0, limit - remaining);
  return { limit, used, remaining, currency: mandate.limit.currency, fraction: limit > 0 ? Math.min(1, used / limit) : 0 };
}

/** Latest state per mandate id (state events can be replaced). */
export function activeMandates(mandates: Mandate[]): Mandate[] {
  return mandates.filter((m) => m.status === "active" || m.status === "proposed" || m.status === "paused");
}

/**
 * Pure: thread replies leave the main timeline and are grouped by root; each
 * root gets a summary (count, last reply, who replied).
 */
export function splitThreads(all: TimelineItem[]): { items: TimelineItem[]; threads: Record<string, TimelineItem[]> } {
  const threads: Record<string, TimelineItem[]> = {};
  const items: TimelineItem[] = [];
  for (const item of all) {
    if (item.threadRoot) (threads[item.threadRoot] ??= []).push(item);
    else items.push(item);
  }
  for (const item of items) {
    const replies = threads[item.id];
    if (!replies?.length) continue;
    const seen = new Set<string>();
    const participants: NonNullable<TimelineItem["thread"]>["participants"] = [];
    for (const r of [...replies].reverse()) {
      if (seen.has(r.senderId) || participants.length >= 4) continue;
      seen.add(r.senderId);
      participants.push({ userId: r.senderId, name: r.senderName, avatarUrl: r.senderAvatar, isAgent: r.isAgent });
    }
    item.thread = { count: replies.length, lastTs: replies.at(-1)?.ts ?? item.ts, participants };
  }
  return { items, threads };
}
