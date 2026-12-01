// Session orchestration: boot, sign in, onboarding decision, sign out.
import type { LoginResult } from "@w4/events";
import { HttpApiEvent } from "matrix-js-sdk";
import type { StoredSession } from "../../../shared/ipc";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useTimeline } from "@/stores/timeline";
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

const set = (patch: Parameters<ReturnType<typeof useSession.getState>["set"]>[0]) => useSession.getState().set(patch);

export async function boot(): Promise<void> {
  const stored = await bridge.session.load();
  if (!stored) {
    set({ phase: "signed-out" });
    return;
  }
  await connect(stored, false).catch(async (err) => {
    console.error("[session] restore failed", err);
    await signOut(true);
    set({ error: "Please sign in again." });
  });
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
    const started = Date.now();
    const tick = () => (isPrepared() || Date.now() - started > timeoutMs ? resolve() : setTimeout(tick, 100));
    tick();
  });
}

async function connect(stored: StoredSession, isNew: boolean): Promise<void> {
  setApiToken(stored.accessToken);
  set({ phase: "connecting", userId: stored.userId, deviceId: stored.deviceId, isNew, sync: "syncing" });
  setRefreshHandler(markAll);
  const client = await startMatrix(stored, attachEngine);
  client.on(HttpApiEvent.SessionLoggedOut, () => {
    void signOut(true).then(() => set({ error: "You were signed out. Please sign in again." }));
  });
  void loadAgents();
  void loadSocial();
  connectSocialEvents(stored.accessToken);
  const [me, profile] = await Promise.all([api.me().catch(() => null), myProfile()]);
  set({ me, displayName: me?.displayName || profile.displayName, avatarUrl: me?.avatarUrl ?? profile.avatarUrl });
  await waitForFirstSync(isNew ? 15_000 : 4_000);
  const status = await cryptoStatus().catch(() => null);
  set({ crypto: status });
  if (isNew || (me && !me.onboarded)) set({ phase: "onboarding" });
  else if (status?.accountHasCrossSigning && !status.deviceVerified) set({ phase: "verify-device" });
  else set({ phase: "ready" });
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
  disconnectSocialEvents();
  detachEngine();
  if (local) stopMatrix();
  else await signOutMatrix();
  await bridge.session.clear();
  setApiToken(null);
  bridge.setBadge(0);
  useRooms.getState().reset();
  useTimeline.getState().reset();
  useSocial.getState().set({ friends: [], incoming: [], outgoing: [], blocked: [], loaded: false });
  useAgents.getState().set({ installed: [] });
  useUi.getState().go({ type: "home" });
  set({ phase: "signed-out", userId: null, deviceId: null, me: null, crypto: null, displayName: "", avatarUrl: null });
}

export function myUserId(): string {
  return mx().getSafeUserId();
}
