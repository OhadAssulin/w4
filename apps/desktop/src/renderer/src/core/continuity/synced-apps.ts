// Where your apps live (inline / side panel) and the apps you saved follow you
// to your other devices, through your account data ("w4.apps").
import { AppsSync, W4 } from "@w4/events";
import type { MatrixClient } from "matrix-js-sdk";
import { useSavedApps } from "@/components/apps/saved-apps";
import { useUi } from "@/stores/ui";
import { readAccountData, writeAccountData } from "./account-data";
import { mergeApps, sameJson } from "./sync-model";

let base: AppsSync | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const local = (): AppsSync => ({ places: useUi.getState().appPlaces, saved: useSavedApps.getState().apps });

function apply(next: AppsSync): void {
  if (!sameJson(next.places, useUi.getState().appPlaces)) useUi.getState().replaceAppPlaces(next.places);
  if (!sameJson(next.saved, useSavedApps.getState().apps)) useSavedApps.getState().replace(next.saved);
}

function publish(c: MatrixClient): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = local();
    if (base && sameJson(now, base)) return;
    base = now;
    void writeAccountData(c, W4.APPS, now).catch(() => undefined);
  }, 800);
}

/** Starts syncing; returns the stop function. */
export function startAppsSync(c: MatrixClient): () => void {
  const parsed = AppsSync.safeParse(readAccountData(c, W4.APPS) ?? {});
  const remote = parsed.success ? parsed.data : { places: {}, saved: [] };
  const merged = mergeApps(remote, local());
  apply(merged);
  base = remote;
  publish(c);
  const unsubUi = useUi.subscribe((s, p) => s.appPlaces !== p.appPlaces && publish(c));
  const unsubSaved = useSavedApps.subscribe((s, p) => s.apps !== p.apps && publish(c));
  return () => {
    clearTimeout(timer);
    unsubUi();
    unsubSaved();
    base = null;
  };
}

/** Another device changed them. */
export function onAppsAccountData(content: unknown): void {
  const parsed = AppsSync.safeParse(content);
  if (!parsed.success || (base && sameJson(parsed.data, base))) return;
  base = parsed.data;
  apply(parsed.data);
}
