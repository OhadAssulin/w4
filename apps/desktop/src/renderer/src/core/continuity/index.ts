// Moving between your devices: app placements and saved apps, pinned websites
// (account data) and handoff (encrypted to your own devices). Started with the
// Matrix engine.
import { W4 } from "@w4/events";
import type { MatrixClient } from "matrix-js-sdk";
import { startHandoff } from "./handoff";
import { onAppsAccountData, startAppsSync } from "./synced-apps";
import { onSitesAccountData, startSitesSync } from "./synced-sites";

export function startContinuity(c: MatrixClient): () => void {
  const stops = [startAppsSync(c), startSitesSync(c), startHandoff(c)];
  return () => stops.forEach((stop) => stop());
}

export function onContinuityAccountData(type: string, content: unknown): void {
  if (type === W4.APPS) onAppsAccountData(content);
  else if (type === W4.SITES) onSitesAccountData(content);
}
