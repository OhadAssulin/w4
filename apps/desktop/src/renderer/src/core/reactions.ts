// Reaction summaries for the pill on a message and the "who reacted" list. Pure.
import type { Reaction } from "./types";

export interface ReactionSummary {
  /** Up to three emojis, most used first. */
  top: string[];
  total: number;
  mine: string | null;
}

export function summarizeReactions(reactions: Reaction[]): ReactionSummary {
  const sorted = [...reactions].sort((a, b) => b.count - a.count);
  return {
    top: sorted.slice(0, 3).map((r) => r.key),
    total: reactions.reduce((n, r) => n + r.count, 0),
    mine: reactions.find((r) => r.mine)?.key ?? null,
  };
}

export interface Reactor {
  userId: string;
  name: string;
  key: string;
  mine: boolean;
}

/** Everyone who reacted (optionally with one emoji); me first, then by emoji popularity. */
export function reactorsOf(reactions: Reaction[], me: string, key?: string): Reactor[] {
  const list = [...reactions]
    .filter((r) => !key || r.key === key)
    .sort((a, b) => b.count - a.count)
    .flatMap((r) => r.by.map((p) => ({ userId: p.userId, name: p.name, key: r.key, mine: p.userId === me })));
  return [...list.filter((r) => r.mine), ...list.filter((r) => !r.mine)];
}
