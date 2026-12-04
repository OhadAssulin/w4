// What follows you between your devices, as pure functions (unit tested):
// app placements and saved apps, pinned websites, and handoff (where you were,
// what you'd typed).
import type { AppsSync, Handoff, SyncedSite } from "@w4/events";

export const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- apps ---------------------------------------------------------------

/** First sync on a device: what's on the account wins, and moves only this device knew about are kept. */
export function mergeApps(remote: AppsSync, local: AppsSync): AppsSync {
  const saved = [...remote.saved];
  for (const a of local.saved) if (!saved.some((s) => s.appEventId === a.appEventId)) saved.push(a);
  return { places: { ...local.places, ...remote.places }, saved: saved.slice(0, 200) };
}

// ---- pinned websites ------------------------------------------------------

interface TabLike {
  pinned: boolean;
  pinnedUrl: string | null;
  url: string;
  title: string;
  workspace: string;
}

export const siteKey = (s: Pick<SyncedSite, "url" | "workspace">) => `${s.workspace} ${s.url}`;

/** This device's pinned sites, as they sync. */
export function pinnedSitesOf(tabs: TabLike[]): SyncedSite[] {
  return tabs
    .filter((t) => t.pinned && /^https?:\/\//.test(t.pinnedUrl ?? t.url))
    .map((t) => ({ url: t.pinnedUrl ?? t.url, title: t.title, workspace: t.workspace }))
    .sort((a, b) => siteKey(a).localeCompare(siteKey(b)));
}

/**
 * What to change here after another device changed the list (`base`: the list
 * both last agreed on). Sites pinned there get added, sites unpinned there get
 * removed, and a pin made here in the meantime stays.
 */
export function sitesToApply(base: SyncedSite[] | null, remote: SyncedSite[], local: SyncedSite[]): { add: SyncedSite[]; remove: SyncedSite[] } {
  const keys = (l: SyncedSite[]) => new Set(l.map(siteKey));
  const [b, r, l] = [keys(base ?? []), keys(remote), keys(local)];
  return {
    add: remote.filter((s) => !l.has(siteKey(s)) && !b.has(siteKey(s))),
    remove: base ? local.filter((s) => b.has(siteKey(s)) && !r.has(siteKey(s))) : [],
  };
}

/** The list after applying: the remote list plus anything pinned only here. */
export function unionSites(remote: SyncedSite[], local: SyncedSite[], removed: SyncedSite[] = []): SyncedSite[] {
  const gone = new Set(removed.map(siteKey));
  const out = new Map(remote.map((s) => [siteKey(s), s]));
  for (const s of local) if (!out.has(siteKey(s)) && !gone.has(siteKey(s))) out.set(siteKey(s), s);
  return [...out.values()].sort((a, b) => siteKey(a).localeCompare(siteKey(b)));
}

// ---- handoff --------------------------------------------------------------

/** How long the other device's conversation is offered here. */
export const HANDOFF_FRESH_MS = 12 * 3_600_000;

const PLACES: Record<string, string> = { darwin: "your Mac", ios: "your iPhone", win32: "your PC", linux: "your computer" };
export const deviceLabel = (platform: string) => PLACES[platform] ?? "your other device";

/** Show "Continue from …"? Only for something newer than what you've done here, elsewhere than where you are. */
export function shouldOffer(offer: Handoff | null, here: { roomId: string | null; lastActivity: number; now: number }): boolean {
  if (!offer?.roomId) return false;
  if (here.now - offer.ts > HANDOFF_FRESH_MS) return false;
  if (offer.ts <= here.lastActivity) return false;
  return offer.roomId !== here.roomId;
}

/**
 * The draft to keep here for the offered conversation: the other device's,
 * unless you've typed something different here since the two last agreed
 * (`agreed`: what this device last sent or received for it).
 * Undefined: leave this device's draft alone.
 */
export function draftToApply(incoming: string, local: string, agreed: string | undefined): string | undefined {
  if (incoming === local) return undefined;
  if (!local || local === agreed) return incoming;
  return undefined;
}
