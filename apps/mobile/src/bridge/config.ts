// Which W4 server this phone talks to. One origin serves everything
// (infra/caddy): the API at /, Matrix at /_matrix, LiveKit at /livekit/sfu.
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import type { DesktopConfig } from "../../../desktop/src/shared/ipc";
import { normalizeServerUrl } from "../../../desktop/src/shared/server-url";
import { HARNESS_URL } from "./harness";

const KEY = "w4.server";
/**
 * The iOS Simulator shares the Mac's network, so the Mac's entry point is localhost;
 * the Android emulator gets there through `adb reverse tcp:8080 tcp:8080` (the harness does it).
 */
const DEFAULT_SERVER = (import.meta.env.VITE_W4_SERVER as string | undefined) ?? "http://localhost:8080";

export async function savedServer(): Promise<string | null> {
  const { value } = await Preferences.get({ key: KEY });
  return value ? normalizeServerUrl(value) : null;
}

export async function saveServer(origin: string | null): Promise<void> {
  if (origin) await Preferences.set({ key: KEY, value: origin });
  else await Preferences.remove({ key: KEY });
}

export async function loadConfig(): Promise<DesktopConfig> {
  const saved = await savedServer();
  const server = saved ?? normalizeServerUrl(DEFAULT_SERVER) ?? "http://localhost:8080";
  return {
    serverUrl: saved,
    apiUrl: server,
    homeserverUrl: server,
    callsUrl: `${server.replace(/^http/, "ws")}/livekit/sfu`,
    /** "ios" or "android". */
    platform: Capacitor.getPlatform(),
    appVersion: "0.1.0",
    harness: Boolean(HARNESS_URL),
    dev: import.meta.env.DEV,
  };
}
