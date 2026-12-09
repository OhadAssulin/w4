// What a message sends for what was picked in the @ menu and is still in its text:
// m.mentions (people and agents, plus the agents of apps and of an ability),
// "w4.refs" (the apps and the ability, for agents), and pills in formatted_body
// that other clients show as links. Pure (unit tested).
import { MAX_APP_REFS, type MessageRefs } from "@w4/events";
import { isAbility, isApp, tokenOf, type AtCandidate } from "./at-menu";
import { escapeHtml } from "./markdown";

export interface ResolvedRefs {
  userIds: string[];
  /** The text with pills (escaped, line breaks kept), or null when nothing picked is in it. */
  html: string | null;
  /** For "w4.refs" (null: no apps and no ability). */
  refs: MessageRefs | null;
  /** The picks still in the text, in the order they appear (for pills after markdown). */
  present: AtCandidate[];
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function keyed(c: AtCandidate): string {
  return isApp(c) ? `app:${c.eventId}` : isAbility(c) ? `ability:${c.agent}:${c.name}` : `member:${c.userId}`;
}

/** A pick's pill: a link other clients understand (a user, or an event permalink for an app). */
export function pillHtml(c: AtCandidate, roomId: string): string {
  if (isApp(c)) {
    const href = `https://matrix.to/#/${encodeURIComponent(roomId)}/${encodeURIComponent(c.eventId)}`;
    return `<a href="${href}" data-w4-app="${escapeHtml(c.eventId)}">${escapeHtml(c.title)}</a>`;
  }
  if (isAbility(c)) return `<a href="https://matrix.to/#/${encodeURIComponent(c.agent)}" data-w4-ability="${escapeHtml(c.name)}">${escapeHtml(`${c.agentName}:${c.name}`)}</a>`;
  return `<a href="https://matrix.to/#/${encodeURIComponent(c.userId)}">${escapeHtml(c.name)}</a>`;
}

/** Each pick still in the text, longest first so "@Maya Roth" wins over "@Maya"; a token must end at a word boundary. */
function tokenPattern(picks: AtCandidate[]): { pattern: RegExp; byToken: Map<string, AtCandidate> } | null {
  const seen = new Set<string>();
  const unique = picks.filter((c) => (seen.has(keyed(c)) ? false : (seen.add(keyed(c)), true)));
  if (!unique.length) return null;
  const sorted = [...unique].sort((a, b) => tokenOf(b).length - tokenOf(a).length);
  return {
    pattern: new RegExp(`(${sorted.map((c) => escapeRegExp(tokenOf(c))).join("|")})(?![\\p{L}\\p{N}_])`, "gu"),
    byToken: new Map(sorted.map((c) => [tokenOf(c), c])),
  };
}

/** Resolves the picks still present in `text`. Only the first ability counts (one per message). */
export function resolveRefs(text: string, picked: AtCandidate[], roomId: string): ResolvedRefs {
  const none: ResolvedRefs = { userIds: [], html: null, refs: null, present: [] };
  const t = tokenPattern(picked.filter((c) => text.includes(tokenOf(c))));
  if (!t) return none;
  const ids: string[] = [];
  const present: AtCandidate[] = [];
  const addId = (id: string | null) => id && !ids.includes(id) && ids.push(id);
  let html = "";
  let last = 0;
  let ability: AtCandidate | null = null;
  for (const m of text.matchAll(t.pattern)) {
    const c = t.byToken.get(m[0]);
    if (!c || m.index === undefined) continue;
    if (isAbility(c)) {
      if (ability && keyed(ability) !== keyed(c)) continue;
      ability = c;
    }
    if (!present.some((p) => keyed(p) === keyed(c))) present.push(c);
    addId(isApp(c) ? c.agent : isAbility(c) ? c.agent : c.userId);
    html += escapeHtml(text.slice(last, m.index)).replace(/\n/g, "<br>") + pillHtml(c, roomId);
    last = m.index + m[0].length;
  }
  if (!present.length) return none;
  html += escapeHtml(text.slice(last)).replace(/\n/g, "<br>");
  const apps = present.filter(isApp).filter((a) => a.agent).slice(0, MAX_APP_REFS);
  const refs: MessageRefs | null =
    apps.length || ability
      ? {
          apps: apps.map((a) => ({ eventId: a.eventId, title: a.title.slice(0, 120), agent: a.agent as string })),
          ...(ability && isAbility(ability) ? { ability: { agent: ability.agent, name: ability.name } } : {}),
        }
      : null;
  return { userIds: ids, html, refs, present };
}

/**
 * Markdown rendering loses pills: each picked token becomes a placeholder before
 * rendering and its pill after. `render` is the markdown renderer (sanitizing).
 */
export function markdownWithPills(text: string, present: AtCandidate[], roomId: string, render: (md: string) => string): string {
  const t = tokenPattern(present);
  if (!t) return render(text);
  const pills: string[] = [];
  const marked = text.replace(t.pattern, (token) => {
    const c = t.byToken.get(token);
    if (!c) return token;
    pills.push(pillHtml(c, roomId));
    return `\uE000${pills.length - 1}\uE001`;
  });
  return render(marked).replace(/\uE000(\d+)\uE001/g, (_, i: string) => pills[Number(i)] ?? "");
}

/** Pure: a message's refs and mentions merged with an edit's (refs whose text is gone are dropped). */
export function keptOnEdit(text: string, original: { userIds: string[]; refs: MessageRefs | null }, edit: ResolvedRefs): { userIds: string[]; refs: MessageRefs | null } {
  const apps = [...(edit.refs?.apps ?? [])];
  for (const a of original.refs?.apps ?? []) if (text.includes(`@${a.title}`) && !apps.some((x) => x.eventId === a.eventId)) apps.push(a);
  const old = original.refs?.ability;
  const ability = edit.refs?.ability ?? (old && new RegExp(`:${escapeRegExp(old.name)}(?![a-z0-9-])`).test(text) ? old : undefined);
  const userIds = [...new Set([...original.userIds, ...edit.userIds])];
  return { userIds, refs: apps.length || ability ? { apps: apps.slice(0, MAX_APP_REFS), ...(ability ? { ability } : {}) } : null };
}
