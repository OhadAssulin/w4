// Session orchestration: boot, sign in, onboarding decision, sign out.
import { leaveCall } from "./calls/calls";
import type { LoginResult } from "@w4/events";
import { HttpApiEvent } from "matrix-js-sdk";
import type { StoredSession } from "../../../shared/ipc";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useTimeline } from "@/stores/timeline";
import { useBackgrounds } from "./backgrounds";
import { useUi } from "@/stores/ui";
import { loadAgents } from "./agents";
import { api, setApiToken } from "./api";
import { bridge } from "./config";
import { loginWithJwt, mx, signOutMatrix, startMatrix, stopMatrix } from "./matrix/client";
import { cryptoStatus } from "./matrix/crypto";
import { attachEngine, detachEngine, isPrepared, markAll } from "./matrix/engine";
import { myProfile } from "./matrix/profile";
import { setRefreshHandler } from "./matrix/refresh";
import { connectSocialEvents, disconnectSocialEvents, loadSocial } from "./social";
import { forgetSent } from "./composer-history";

const set = (patch: Parameters<ReturnType<typeof useSession.getState>["set"]>[0]) => useSession.getState().set(patch);

export async function boot(): Promise<void> {
  // Fetch and compile the crypto library while the keychain is read: signing in needs it next (it loads once).
  void import("@matrix-org/matrix-sdk-crypto-wasm").then((m) => m.initAsync()).catch(() => undefined);
  const stored = await bridge.session.load();
  if (!stored) {
    set({ phase: "signed-out" });
    return;
  }
  try {
    await connect(stored, false);
  } catch (err) {
    console.error("[session] restore failed:", err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    stopMatrix();
    if (isSessionGone(err)) {
      await signOut(true);
      set({ error: "Your session ended. Please sign in again." });
    } else {
      // Keep the session: this is usually the network. The user can retry or sign out.
      set({ phase: "restore-error", error: "We couldn't open your conversations." });
    }
  }
}

/** Token revoked, or the local crypto store belongs to another device: a new sign-in is required. */
function isSessionGone(err: unknown): boolean {
  const e = err as { errcode?: string; httpStatus?: number; message?: string };
  if (e?.errcode === "M_UNKNOWN_TOKEN" || e?.httpStatus === 401) return true;
  return /doesn't match|does not match|account in the store/i.test(e?.message ?? "");
}

export async function signIn(result: LoginResult): Promise<void> {
  set({ phase: "connecting", error: null });
  try {
    const stored = await loginWithJwt(result);
    await bridge.session.save(stored);
    await connect(stored, result.isNew);
  } catch (err) {
    console.error("[session] sign-in failed", err);
    stopMatrix();
    set({ phase: "signed-out", error: "We couldn't sign you in. Please try again." });
  }
}

function waitForFirstSync(timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (isPrepared()) return resolve();
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    // The engine marks the room list loaded the moment the first sync is prepared.
    const unsubscribe = useRooms.subscribe(() => {
      if (isPrepared()) done();
    });
  });
}

async function connect(stored: StoredSession, isNew: boolean): Promise<void> {
  setApiToken(stored.accessToken);
  set({ phase: "connecting", userId: stored.userId, deviceId: stored.deviceId, isNew, sync: "syncing" });
  setRefreshHandler(markAll);
  const startedAt = performance.now();
  // Only needs the API token: ask while Matrix starts.
  const mePromise = api.me().catch(() => null);
  const client = await startMatrix(stored, attachEngine);
  client.on(HttpApiEvent.SessionLoggedOut, () => {
    void signOut(true).then(() => set({ error: "You were signed out. Please sign in again." }));
  });
  void loadAgents();
  void loadSocial();
  connectSocialEvents(stored.accessToken);
  const [me, profile] = await Promise.all([mePromise, myProfile()]);
  set({ me, displayName: me?.displayName || profile.displayName, avatarUrl: me?.avatarUrl ?? profile.avatarUrl });
  await waitForFirstSync(isNew ? 15_000 : 4_000);
  const firstSyncMs = Math.round(performance.now() - startedAt);
  console.info(`[w4] first sync after ${firstSyncMs} ms (${client.getRooms().length} rooms)`);
  set({ firstSyncMs });
  const status = await cryptoStatus().catch(() => null);
  set({ crypto: status });
  // An account with cross-signing keys was set up on another device: this is a new device, not a new person.
  const onboarded =
    me?.onboarded ||
    Boolean(me?.personalAgentRoomId) ||
    localStorage.getItem(onboardedKey(stored.userId)) === "1" ||
    Boolean(status?.accountHasCrossSigning);
  if (!onboarded && (isNew || me)) set({ phase: "onboarding" });
  else if (status?.accountHasCrossSigning && !status.deviceVerified) set({ phase: "verify-device" });
  else set({ phase: "ready" });
}

const onboardedKey = (userId: string) => `w4.onboarded.${userId}`;

/** Onboarding finished on this device (also recorded on the server when possible). */
export function markOnboarded(): void {
  const userId = useSession.getState().userId;
  if (userId) localStorage.setItem(onboardedKey(userId), "1");
  useSession.getState().set({ phase: "ready", isNew: false });
}

export async function refreshCrypto(): Promise<void> {
  set({ crypto: await cryptoStatus().catch(() => null) });
}

export async function refreshMe(): Promise<void> {
  const me = await api.me().catch(() => null);
  if (me) set({ me, displayName: me.displayName, avatarUrl: me.avatarUrl });
}

/** local=true skips the server logout (e.g. the token is already invalid). */
export async function signOut(local = false): Promise<void> {
  await leaveCall().catch(() => undefined);
  disconnectSocialEvents();
  detachEngine();
  if (local) stopMatrix();
  else await signOutMatrix();
  await bridge.session.clear();
  setApiToken(null);
  bridge.setBadge(0);
  useRooms.getState().reset();
  useTimeline.getState().reset();
  forgetSent();
  useBackgrounds.getState().set({});
  useSocial.getState().set({ friends: [], incoming: [], outgoing: [], blocked: [], loaded: false });
  useAgents.getState().set({ installed: [] });
  useUi.getState().go({ type: "home" });
  set({ phase: "signed-out", userId: null, deviceId: null, me: null, crypto: null, displayName: "", avatarUrl: null });
}

export function myUserId(): string {
  return mx().getSafeUserId();
}
