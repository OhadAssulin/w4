// What the ⌘T box offers for what you typed: people, agents, conversations,
// open sites and sites you've visited, plus "open this address" and web search.
// One best "top hit" across all of them drives the inline autocomplete.
import { fuzzyScore, looksLikeUrl } from "@/core/fuzzy";
import { hostOf as host } from "@/core/layout/layout-names";
import { openDm } from "@/components/common/open-dm";
import type { RoomSummary } from "@/core/types";
import { openSite, showSite } from "@/screens/oldweb/oldweb-store";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import type { HistoryHit, OldWebTab } from "../../../../shared/ipc";
import { askGoToAgent, goToAgent } from "@/core/go-to-agent";
import { displayName } from "@/core/contacts";
import { myNameFor, myNameForMxid } from "@/core/agents";
import { searchUrl } from "../../../../shared/search";
import { useSavedApps } from "@/components/apps/saved-apps";
import { isPhone } from "@/hooks/usePhone";

export type LauncherKind = "tab" | "site" | "room" | "person" | "agent" | "app" | "url" | "search" | "ask";

export interface LauncherItem {
  id: string;
  kind: LauncherKind;
  group: string;
  label: string;
  sub?: string;
  /** Text the input autocompletes to when this is the top hit (e.g. "github.com", "Ben Okafor"). */
  complete?: string;
  score: number;
  /** For icons: avatar / favicon / room icon. */
  userId?: string;
  avatarUrl?: string | null;
  favicon?: string | null;
  roomIcon?: string;
  run: () => void;
}

const ui = () => useUi.getState();

/** A site matched by its host first ("git" → github.com), then by title. */
function siteScore(url: string, title: string, q: string): number {
  return Math.max(fuzzyScore(host(url), q) + 5, fuzzyScore(title, q));
}

const KIND_GROUP = { tab: "Open tabs", site: "Websites", room: "Conversations" } as const;

export function launcherItems(query: string, tabs: OldWebTab[], history: HistoryHit[]): LauncherItem[] {
  const q = query.trim();
  const workspace = ui().workspace;
  const rooms = Object.values(useRooms.getState().rooms).filter((r) => r.membership === "join");
  const openTabs = tabs.filter((t) => t.workspace === workspace);

  if (!q) {
    const recentTabs = [...openTabs].sort((a, b) => b.lastActiveAt - a.lastActiveAt).slice(0, 4).map((t) => tabItem(t, 1));
    const recentRooms = [...rooms].sort((a, b) => b.lastTs - a.lastTs).slice(0, 5).map((r) => roomItem(r, 1));
    const openUrls = new Set(openTabs.map((t) => t.url));
    const frequent = history.filter((h) => !openUrls.has(h.url)).slice(0, 4).map((h) => siteItem(h, 1));
    return [...recentTabs, ...recentRooms, ...frequent, ...(isPhone() ? savedApps("", 3) : [])];
  }

  const found: LauncherItem[] = [];
  for (const t of openTabs) found.push(tabItem(t, siteScore(t.url, t.title, q) + 4));
  const openUrls = new Set(openTabs.map((t) => t.url));
  for (const h of history) if (!openUrls.has(h.url)) found.push(siteItem(h, siteScore(h.url, h.title, q)));
  // DMs show as the person/agent below, so only list groups and activities as conversations.
  const dmWith = new Set(rooms.filter((r) => r.dmUserId).map((r) => r.dmUserId));
  for (const r of rooms) if (!r.dmUserId) found.push(roomItem(r, fuzzyScore(r.name, q) + 2));
  for (const f of useSocial.getState().friends) {
    const p = f.profile;
    const name = displayName(p.userId, p.displayName);
    // Find people by the name you gave them or by their own.
    const score = Math.max(fuzzyScore(name, q), fuzzyScore(p.displayName, q), p.handle ? fuzzyScore(p.handle, q) - 2 : 0) + (dmWith.has(p.userId) ? 3 : 0);
    found.push({ id: `person:${p.userId}`, kind: "person", group: "People", label: name, sub: p.handle ? `@${p.handle}` : undefined, complete: name, score, userId: p.userId, avatarUrl: p.avatarUrl, run: () => openDm(p.userId) });
  }
  for (const a of useAgents.getState().catalog) {
    const name = displayName(a.mxid, myNameFor(a));
    const score = Math.max(fuzzyScore(name, q), fuzzyScore(a.name, q), q.length >= 3 && a.tagline.toLowerCase().includes(q.toLowerCase()) ? 30 : 0);
    found.push({ id: `agent:${a.id}`, kind: "agent", group: "Agents", label: name, sub: a.tagline, complete: name, score, userId: a.mxid, run: () => openDm(a.mxid) });
  }
  // Your saved apps: on a Mac they're in the ⌘K palette; a phone has only this box.
  if (isPhone()) found.push(...savedApps(q, Infinity));
  const matches = found.filter((i) => i.score > 20).sort((a, b) => b.score - a.score);
  const perGroup = new Map<string, number>();
  const shown = matches.filter((i) => {
    const n = (perGroup.get(i.kind) ?? 0) + 1;
    perGroup.set(i.kind, n);
    return n <= 4;
  });

  const tail: LauncherItem[] = [];
  if (looksLikeUrl(q)) tail.push({ id: "url", kind: "url", group: "Web", label: `Open ${q}`, score: 0, run: () => openSite(q) });
  const search: LauncherItem = { id: "search", kind: "search", group: "Web", label: `Search Google for “${q}”`, score: 0, run: () => openSite(searchUrl(q)) };
  tail.push(search);
  const agent = goToAgent();
  if (agent) tail.push({ id: "ask", kind: "ask", group: "Web", label: `Ask ${myNameForMxid(agent.mxid, agent.name)}: ${q}`, score: 0, run: () => void askGoToAgent(q) });

  // A typed address beats everything except an exact site/person match.
  const top = shown[0];
  if (looksLikeUrl(q) && (!top || top.score < 90)) return [...tail.slice(0, 1).map((i) => ({ ...i, group: "Top hit" })), ...shown, ...tail.slice(1)];
  // Not an address, and not much like a name you know (a person, agent, conversation or site): search Google.
  if (!top || top.score < NAME_LIKE) return [{ ...search, group: "Top hit" }, ...shown, ...tail.filter((i) => i !== search)];
  return [{ ...top, group: "Top hit" }, ...shown.slice(1), ...tail];
}

/** Saved apps (the library), best match first: all of them for a query, the latest few without one. */
function savedApps(q: string, max: number): LauncherItem[] {
  const all = useSavedApps.getState().apps;
  return (q ? all : all.slice(0, max)).map((a) => ({
    id: `app:${a.appEventId}`,
    kind: "app" as const,
    group: "Saved apps",
    label: a.title,
    complete: a.title,
    score: q ? fuzzyScore(a.title, q) : 1,
    roomIcon: a.icon || "app-window",
    run: () => (ui().go({ type: "room", roomId: a.roomId }), ui().openAppIn(a.roomId, a.appEventId, "app")),
  }));
}

/** A match this good (the start of a name or a word in it) is what you meant; less, and Enter searches Google. */
const NAME_LIKE = 60;

function tabItem(t: OldWebTab, score: number): LauncherItem {
  return { id: `tab:${t.id}`, kind: "tab", group: KIND_GROUP.tab, label: t.title || host(t.url), sub: `${host(t.url)} · Switch to tab`, complete: host(t.url), score, favicon: t.favicon, run: () => showSite(t.id) };
}

function siteItem(h: HistoryHit, score: number): LauncherItem {
  return { id: `site:${h.url}`, kind: "site", group: KIND_GROUP.site, label: h.title || h.host, sub: h.url.replace(/^https?:\/\//, ""), complete: h.host, score, run: () => openSite(h.url) };
}

function roomItem(r: RoomSummary, score: number): LauncherItem {
  return { id: `room:${r.roomId}`, kind: "room", group: KIND_GROUP.room, label: r.name, sub: r.preview, complete: r.name, score, roomIcon: r.icon, run: () => ui().go({ type: "room", roomId: r.roomId }) };
}
