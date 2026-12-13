// Push from the server on this Mac, for as long as W4 runs: connected once you're
// signed in, dropped when you sign out. While W4's window is up its UI shows its own,
// decrypted notifications, so pushes are only logged; without the UI (W4 kept in the
// menu bar after you quit, or the UI crashed) they become notifications here.
import { net } from "electron";
import { hostname } from "node:os";
import type { NotifyPayload } from "../../shared/ipc";
import { loadSession } from "../session-store";
import { PushClient } from "./client";
import { pushNotification, type DevicePush, type PushPrefs } from "./policy";
import { loadPushPrefs, savePushPrefs } from "./prefs-store";
import { brandName } from "../brand";

export interface PushServiceOptions {
  apiUrl: string;
  /** The UI is running and shows its own notifications. */
  uiAlive: () => boolean;
  show: (payload: NotifyPayload) => void;
  /** The session stopped working (signed out on another device, or revoked). */
  onSignedOut?: () => void;
}

const verbose = () => Boolean(process.env.W4_SCREENSHOT) || process.env.W4_NOTIFY_LOG === "1";
export const pushLog = (line: string): void => {
  if (verbose()) console.log(line);
};

let options: PushServiceOptions | null = null;
let client: PushClient | null = null;
let prefs: PushPrefs | null = null;
let signedIn = false;

/** Read lazily: userData is only final once index.ts has applied W4_USER_DATA. */
const choices = (): PushPrefs => (prefs ??= loadPushPrefs());

const deviceName = () => `${brandName()} on ${hostname().replace(/\.local$/, "")}`.slice(0, 100);

function onPush(push: DevicePush): void {
  if (!push.eventId) return; // a count only (read on another device)
  const what = push.invite ? "invite" : push.type;
  if (options?.uiAlive()) return pushLog(`[push] ${what} in ${push.roomId}: the window shows it`);
  const payload = pushNotification(choices(), push, Date.now(), brandName());
  if (!payload) return pushLog(`[push] ${what} in ${push.roomId}: not shown (your notification choices)`);
  pushLog(`[push] ${what} in ${push.roomId}: shown`);
  options?.show(payload);
}

async function connect(): Promise<void> {
  if (!options) return;
  const session = await loadSession();
  signedIn = Boolean(session);
  if (!session) return void stopClient();
  // Same device and token: already connected.
  if (client && client.deviceId === session.deviceId && client.token === session.accessToken) return;
  stopClient();
  client = new PushClient({
    apiUrl: options.apiUrl,
    session,
    deviceName: deviceName(),
    appName: brandName(),
    fetch: net.fetch as typeof fetch,
    onPush,
    onSignedOut: () => {
      signedIn = false;
      client = null;
      options?.onSignedOut?.();
    },
    log: pushLog,
  });
  client.start();
}

function stopClient(): void {
  client?.stop();
  client = null;
}

/** macOS only: connects now if you're signed in (and again whenever the UI saves a new session). */
export function startPush(opts: PushServiceOptions): void {
  if (process.platform !== "darwin") return;
  options = opts;
  void connect().catch((err: Error) => console.warn("[push] couldn't connect:", err.message));
}

/** The UI signed in (or refreshed its session). */
export function pushSessionSaved(): void {
  if (options) void connect().catch((err: Error) => console.warn("[push] couldn't connect:", err.message));
}

/** The UI signed out: stop, and have the API forget this device. */
export function pushSessionCleared(): void {
  signedIn = false;
  const c = client;
  client = null;
  void c?.forget();
}

export function setPushPrefs(next: PushPrefs): void {
  prefs = next;
  savePushPrefs(next);
}

export const currentPushPrefs = (): PushPrefs => choices();
export const pushSignedIn = (): boolean => signedIn;
