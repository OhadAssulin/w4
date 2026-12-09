// The @ menu: people and agents, the conversation's apps, and its agents'
// abilities ("@Noa:shortlist"), filtered as you type (contains, case and accents
// ignored) and shown in groups. Pure (unit tested); see docs/plan/at-menu/1-menu.md.
import type { MentionCandidate } from "./mentions";

/** One of the room's apps. */
export interface AppCandidate {
  kind: "app";
  eventId: string;
  title: string;
  icon: string;
  /** The app's agent (its card's sender), or null while only a stored copy is known. */
  agent: string | null;
  agentName: string | null;
  /** Where it lives for you (null: not known yet). */
  place: "inline" | "panel" | "layout" | null;
  /** Its agent left the room: nobody can change it. */
  agentLeft: boolean;
  /** When it was posted (0: not known). */
  ts: number;
}

/** One of an agent's abilities. */
export interface AbilityCandidate {
  kind: "ability";
  agent: string;
  /** The agent's own name here: what goes in the message. */
  agentName: string;
  /** What you call it, when you renamed it (shown in the menu, never sent). */
  agentLabel?: string;
  name: string;
  description: string;
  hint?: string;
  /** The agent's Agent Store id (for its abilities popup). */
  agentId?: string;
  /** Paid, and you haven't accepted its price: picking it opens the popup instead. */
  needsPurchase?: boolean;
  /** "$0.50 per use", for one you'd have to pay for. */
  priceLabel?: string;
}

export type AtCandidate = MentionCandidate | AppCandidate | AbilityCandidate;

export const isApp = (c: AtCandidate): c is AppCandidate => c.kind === "app";
export const isAbility = (c: AtCandidate): c is AbilityCandidate => c.kind === "ability";
export const isMember = (c: AtCandidate): c is MentionCandidate => c.kind === undefined || c.kind === "member";

/** What goes in the message for a pick: "@Maya", "@Hotel shortlist", "@Noa:shortlist". */
export function tokenOf(c: AtCandidate): string {
  if (isApp(c)) return `@${c.title}`;
  if (isAbility(c)) return `@${c.agentName}:${c.name}`;
  return `@${c.name}`;
}

/** What the menu shows for it. */
export function labelOf(c: AtCandidate): string {
  if (isApp(c)) return c.title;
  if (isAbility(c)) return `${c.agentLabel ?? c.agentName}:${c.name}`;
  return c.label ?? c.name;
}

/** A stable key for a row. */
export function keyOf(c: AtCandidate): string {
  if (isApp(c)) return `app:${c.eventId}`;
  if (isAbility(c)) return `ability:${c.agent}:${c.name}`;
  return `member:${c.userId}`;
}

/** Lower case, accents gone: "Café" and "cafe" match. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 3: it starts with the query; 2: a word in it does; 1: it contains it; 0: no match. */
export function matchScore(text: string, query: string): number {
  const t = fold(text);
  const q = fold(query);
  if (!q) return 1;
  if (t.startsWith(q)) return 3;
  if (t.split(/[\s:.\-_/]+/).some((w) => w.startsWith(q))) return 2;
  return t.includes(q) ? 1 : 0;
}

function memberScore(c: MentionCandidate, q: string): number {
  const local = c.userId.slice(1).split(":")[0] ?? "";
  const named = Math.max(matchScore(c.name, q), c.label ? matchScore(c.label, q) : 0);
  return named === 3 ? 3 : Math.max(named, matchScore(local, q) === 3 ? 2 : 0);
}

function abilityScore(c: AbilityCandidate, q: string): number {
  const colon = q.indexOf(":");
  if (colon >= 0) {
    const agentPart = q.slice(0, colon);
    const abilityPart = q.slice(colon + 1);
    const agentOk = matchScore(c.agentName, agentPart) > 0 || (c.agentLabel ? matchScore(c.agentLabel, agentPart) > 0 : false);
    return agentOk ? matchScore(c.name, abilityPart) : 0;
  }
  return Math.max(matchScore(labelOf(c), q), matchScore(`${c.agentName}:${c.name}`, q), matchScore(c.name, q) === 3 ? 2 : 0);
}

export interface AtGroups {
  members: MentionCandidate[];
  apps: AppCandidate[];
  abilities: AbilityCandidate[];
}

export const EMPTY_LIMITS = { members: 4, apps: 3, abilities: 3 } as const;
export const QUERY_LIMIT = 8;

function ranked<T>(list: T[], score: (c: T) => number, name: (c: T) => string): T[] {
  return list
    .map((c, i) => ({ c, i, s: score(c) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i || name(a.c).localeCompare(name(b.c)))
    .map((x) => x.c);
}

/** How many rows each group gets out of `total`: at least `floor` each (when it has them), the rest in group order. */
export function allocate(counts: number[], total = QUERY_LIMIT, floor = 2): number[] {
  const out = counts.map((n) => Math.min(n, floor));
  let left = total - out.reduce((a, b) => a + b, 0);
  if (left < 0) {
    // More groups than room: trim from the last.
    for (let i = out.length - 1; i >= 0 && left < 0; i--) {
      const cut = Math.min(out[i]!, -left);
      out[i]! -= cut;
      left += cut;
    }
    return out;
  }
  for (let i = 0; i < counts.length && left > 0; i++) {
    const more = Math.min(counts[i]! - out[i]!, left);
    out[i]! += more;
    left -= more;
  }
  return out;
}

/**
 * The menu's rows for what's typed after "@". `allowAbility`: false once the
 * message has one (one ability per message). A query with ":" lists abilities only.
 */
export function filterAt(all: AtGroups, query: string, opts: { allowAbility: boolean }): AtGroups {
  const q = query.trim();
  const abilitiesOnly = q.includes(":");
  const members = abilitiesOnly ? [] : ranked(all.members, (c) => memberScore(c, q), (c) => c.name);
  // Apps keep their order (newest first) among equal matches.
  const apps = abilitiesOnly ? [] : ranked(all.apps, (c) => matchScore(c.title, q), (c) => c.title);
  const abilities = opts.allowAbility ? ranked(all.abilities, (c) => abilityScore(c, q), labelOf) : [];
  if (!q) return { members: members.slice(0, EMPTY_LIMITS.members), apps: apps.slice(0, EMPTY_LIMITS.apps), abilities: abilities.slice(0, EMPTY_LIMITS.abilities) };
  const [m, a, b] = allocate([members.length, apps.length, abilities.length]);
  return { members: members.slice(0, m), apps: apps.slice(0, a), abilities: abilities.slice(0, b) };
}

/** The rows in menu order (what ↑ ↓ moves through). */
export const flatten = (g: AtGroups): AtCandidate[] => [...g.members, ...g.apps, ...g.abilities];
