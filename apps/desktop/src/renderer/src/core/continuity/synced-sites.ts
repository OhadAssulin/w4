// Your pinned websites follow you to your other devices, through your account
// data ("w4.sites"). A site pinned elsewhere shows up here pinned and asleep; one
// unpinned elsewhere goes. Logins stay on each device (they're its cookies).
import { SitesSync, W4, type SyncedSite } from "@w4/events";
import type { MatrixClient } from "matrix-js-sdk";
import { bridge } from "@/core/config";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { readAccountData, writeAccountData } from "./account-data";
import { pinnedSitesOf, sameJson, siteKey, sitesToApply, unionSites } from "./sync-model";

/** The list this device and the account last agreed on. */
let base: SyncedSite[] | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const localSites = () => pinnedSitesOf(useOldWeb.getState().tabs);

function applyHere(add: SyncedSite[], remove: SyncedSite[]): void {
  for (const s of add) bridge.oldWeb.addPinned(s.url, s.title, s.workspace);
  const gone = new Set(remove.map(siteKey));
  for (const t of useOldWeb.getState().tabs) {
    if (!t.pinned || !gone.has(siteKey({ url: t.pinnedUrl ?? t.url, workspace: t.workspace }))) continue;
    bridge.oldWeb.setPinned(t.id, false);
    bridge.oldWeb.close(t.id);
  }
}

function publish(c: MatrixClient): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = localSites();
    if (base && sameJson(now, base)) return;
    base = now;
    void writeAccountData(c, W4.SITES, { pinned: now }).catch(() => undefined);
  }, 800);
}

function parse(content: unknown): SyncedSite[] {
  const parsed = SitesSync.safeParse(content ?? {});
  return parsed.success ? parsed.data.pinned : [];
}

function begin(c: MatrixClient): void {
  const remote = parse(readAccountData(c, W4.SITES));
  const local = localSites();
  const { add } = sitesToApply(null, remote, local);
  applyHere(add, []);
  base = remote;
  // Sites only this device had pinned join the list.
  if (!sameJson(unionSites(remote, local), remote)) publish(c);
}

/** Starts syncing once the website state is in; returns the stop function. */
export function startSitesSync(c: MatrixClient): () => void {
  let started = false;
  const go = () => {
    if (started || !useOldWeb.getState().loaded) return;
    started = true;
    begin(c);
  };
  go();
  const unsub = useOldWeb.subscribe((s, p) => {
    if (!started) return go();
    if (s.tabs !== p.tabs && !sameJson(pinnedSitesOf(s.tabs), pinnedSitesOf(p.tabs))) publish(c);
  });
  return () => {
    clearTimeout(timer);
    unsub();
    base = null;
  };
}

/** Another device changed the list. */
export function onSitesAccountData(content: unknown): void {
  const remote = parse(content);
  if (base === null || sameJson(remote, base)) return;
  const { add, remove } = sitesToApply(base, remote, localSites());
  base = remote;
  applyHere(add, remove);
}
