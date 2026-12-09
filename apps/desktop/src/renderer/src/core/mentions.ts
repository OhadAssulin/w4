// Mentions: the composer tracks who was picked from the @ menu; on send we
// produce Matrix intentional mentions (m.mentions) and pills in formatted_body.
import { tokenOf, type AtCandidate } from "./at-menu";
import { resolveRefs } from "./at-refs";

export interface MentionCandidate {
  /** A person or an agent (the @ menu also lists apps and abilities: core/at-menu.ts). */
  kind?: "member";
  userId: string;
  /** Their real name: what goes in the message everyone reads. */
  name: string;
  /** What you call them, when you renamed them (shown in the menu, never sent). */
  label?: string;
  isAgent: boolean;
}

export interface MentionQuery {
  /** Text typed after "@". */
  query: string;
  /** Index of the "@" in the text. */
  start: number;
}

/** Finds an in-progress "@name" right before the caret. */
export function activeMention(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, caret);
  // ":" too: "@noa:sh" narrows to Noa's abilities.
  const match = before.match(/(^|\s)@([\p{L}\p{N}_.:-]{0,48})$/u);
  if (!match) return null;
  return { query: match[2] ?? "", start: caret - (match[2]?.length ?? 0) - 1 };
}

export function filterCandidates(all: MentionCandidate[], query: string, limit = 6): MentionCandidate[] {
  const q = query.toLowerCase();
  return all
    .map((c) => ({ c, score: score(c, q) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => x.c);
}

function score(c: MentionCandidate, q: string): number {
  if (!q) return 1;
  // Typing either the name you gave them or their own finds them.
  return Math.max(nameScore(c.name.toLowerCase(), c, q), c.label ? nameScore(c.label.toLowerCase(), c, q) : 0);
}

function nameScore(name: string, c: MentionCandidate, q: string): number {
  const local = c.userId.slice(1).split(":")[0]?.toLowerCase() ?? "";
  if (name.startsWith(q)) return 3;
  if (name.split(/\s+/).some((w) => w.startsWith(q)) || local.startsWith(q)) return 2;
  return name.includes(q) ? 1 : 0;
}

/** Replaces the "@query" being typed with "@Name " (an app's "@Title ", an ability's "@Noa:shortlist "). Returns new text and caret. */
export function insertMention(text: string, q: MentionQuery, c: AtCandidate): { text: string; caret: number } {
  const end = q.start + 1 + q.query.length;
  const inserted = `${tokenOf(c)} `;
  return { text: text.slice(0, q.start) + inserted + text.slice(end), caret: q.start + inserted.length };
}

export interface MentionResult {
  userIds: string[];
  /** HTML with mention pills, or null when the message has no mentions. */
  html: string | null;
}

/** Resolves picked mentions that are still present in the final text. */
export function resolveMentions(text: string, picked: MentionCandidate[]): MentionResult {
  const r = resolveRefs(text, picked, "");
  return { userIds: r.userIds, html: r.html };
}

/** Does this message mention me (intentional mentions or a pill)? */
export function mentionsUser(content: Record<string, unknown>, userId: string): boolean {
  const mentions = content["m.mentions"] as { user_ids?: unknown } | undefined;
  if (Array.isArray(mentions?.user_ids) && mentions.user_ids.includes(userId)) return true;
  const html = typeof content.formatted_body === "string" ? content.formatted_body : "";
  return html.includes(encodeURIComponent(userId)) || html.includes(userId);
}

