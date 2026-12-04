// Mentions: the composer tracks who was picked from the @ menu; on send we
// produce Matrix intentional mentions (m.mentions) and pills in formatted_body.
import { escapeHtml } from "./markdown";

export interface MentionCandidate {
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
  const match = before.match(/(^|\s)@([\p{L}\p{N}_.-]{0,32})$/u);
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

/** Replaces the "@query" being typed with "@Name ". Returns new text and caret. */
export function insertMention(text: string, q: MentionQuery, c: MentionCandidate): { text: string; caret: number } {
  const end = q.start + 1 + q.query.length;
  const inserted = `@${c.name} `;
  return { text: text.slice(0, q.start) + inserted + text.slice(end), caret: q.start + inserted.length };
}

export interface MentionResult {
  userIds: string[];
  /** HTML with mention pills, or null when the message has no mentions. */
  html: string | null;
}

/** Resolves picked mentions that are still present in the final text. */
export function resolveMentions(text: string, picked: MentionCandidate[]): MentionResult {
  const present = dedupe(picked).filter((c) => text.includes(`@${c.name}`));
  if (present.length === 0) return { userIds: [], html: null };
  // Longest names first so "@Maya Roth" wins over "@Maya"; a name must end at a word boundary.
  const sorted = [...present].sort((a, b) => b.name.length - a.name.length);
  const pattern = new RegExp(`(${sorted.map((c) => escapeRegExp(`@${c.name}`)).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  const byToken = new Map(sorted.map((c) => [`@${c.name}`, c]));
  const ids: string[] = [];
  let html = "";
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const c = byToken.get(m[0]);
    if (!c || m.index === undefined) continue;
    if (!ids.includes(c.userId)) ids.push(c.userId);
    html += escapeHtml(text.slice(last, m.index)).replace(/\n/g, "<br>");
    html += `<a href="https://matrix.to/#/${encodeURIComponent(c.userId)}">${escapeHtml(c.name)}</a>`;
    last = m.index + m[0].length;
  }
  if (ids.length === 0) return { userIds: [], html: null };
  html += escapeHtml(text.slice(last)).replace(/\n/g, "<br>");
  return { userIds: ids, html };
}

/** Does this message mention me (intentional mentions or a pill)? */
export function mentionsUser(content: Record<string, unknown>, userId: string): boolean {
  const mentions = content["m.mentions"] as { user_ids?: unknown } | undefined;
  if (Array.isArray(mentions?.user_ids) && mentions.user_ids.includes(userId)) return true;
  const html = typeof content.formatted_body === "string" ? content.formatted_body : "";
  return html.includes(encodeURIComponent(userId)) || html.includes(userId);
}

function dedupe(list: MentionCandidate[]): MentionCandidate[] {
  const seen = new Set<string>();
  return list.filter((c) => (seen.has(c.userId) ? false : (seen.add(c.userId), true)));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
