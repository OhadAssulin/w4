// Matrix client lifecycle: JWT login, Rust crypto with an encrypted IndexedDB
// store, and classic /sync with lazy-loaded members plus an IndexedDB sync cache.
// Why not simplified sliding sync (MSC4186, which Synapse supports)? In
// matrix-js-sdk 45 it needs hand-built list/subscription management and its
// e2ee/to-device extensions are less battle-tested than classic sync. With the
// cache, a restored session renders in ~100-200 ms; a new account's first sync
// is ~200 ms on the dev stack. Revisit for accounts with thousands of rooms.
import type { LoginResult } from "@w4/events";
import { createClient, IndexedDBStore, type MatrixClient } from "matrix-js-sdk";
import type { StoredSession } from "../../../../shared/ipc";
import { deviceDisplayName } from "../../../../shared/platform";
import { config } from "../config";
import { cryptoCallbacks, forgetSecretKeys } from "./secret-keys";
import { brandName } from "../brand";

let current: MatrixClient | null = null;
let currentSession: StoredSession | null = null;

export function mx(): MatrixClient {
  if (!current) throw new Error("Not signed in");
  return current;
}

export function maybeMx(): MatrixClient | null {
  return current;
}

export function session(): StoredSession | null {
  return currentSession;
}

const deviceName = () => deviceDisplayName(config.platform, brandName());

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function loginWithJwt(result: LoginResult): Promise<StoredSession> {
  const tmp = createClient({ baseUrl: result.homeserverUrl });
  const res = await tmp.loginRequest({
    type: "org.matrix.login.jwt",
    token: result.matrixLoginToken,
    initial_device_display_name: deviceName(),
  });
  return {
    userId: res.user_id,
    deviceId: res.device_id,
    accessToken: res.access_token,
    homeserverUrl: result.homeserverUrl,
    storageKey: toB64(crypto.getRandomValues(new Uint8Array(32))),
  };
}

export const cryptoPrefix = (s: StoredSession) => `w4-crypto-${s.userId}-${s.deviceId}`;
const syncDbName = (s: StoredSession) => `w4-sync-${s.userId}`;

/** Creates the client, opens the encrypted crypto store and starts syncing. */
export async function startMatrix(s: StoredSession, beforeStart?: (c: MatrixClient) => void): Promise<MatrixClient> {
  const store = new IndexedDBStore({ indexedDB: window.indexedDB, dbName: syncDbName(s), localStorage: window.localStorage });
  const client = createClient({
    baseUrl: s.homeserverUrl,
    userId: s.userId,
    deviceId: s.deviceId,
    accessToken: s.accessToken,
    store,
    timelineSupport: true,
    cryptoCallbacks,
    verificationMethods: ["m.sas.v1"],
  });
  // The store must be attached to the client before it loads its cache (createClient did that). Loading the
  // cache and opening the crypto store don't depend on each other: do both at once. The store's error still wins.
  const [cache, crypto] = await Promise.allSettled([
    store.startup(),
    client.initRustCrypto({ cryptoDatabasePrefix: cryptoPrefix(s), storageKey: fromB64(s.storageKey) }),
  ]);
  if (cache.status === "rejected") {
    if (crypto.status === "fulfilled") client.stopClient();
    throw cache.reason;
  }
  if (crypto.status === "rejected") throw crypto.reason;
  current = client;
  currentSession = s;
  beforeStart?.(client);
  await client.startClient({ lazyLoadMembers: true, initialSyncLimit: 30, threadSupport: false });
  return client;
}

/** Signs out on the server (best effort) and wipes every local store for this account. */
export async function signOutMatrix(): Promise<void> {
  const client = current;
  const s = currentSession;
  current = null;
  currentSession = null;
  forgetSecretKeys();
  if (!client || !s) return;
  try {
    await client.logout(true);
  } catch {
    client.stopClient();
  }
  await client.clearStores({ cryptoDatabasePrefix: cryptoPrefix(s) }).catch(() => undefined);
  for (const name of [syncDbName(s), `${cryptoPrefix(s)}::matrix-sdk-crypto`, `${cryptoPrefix(s)}::matrix-sdk-crypto-meta`]) {
    indexedDB.deleteDatabase(name);
  }
}

export function stopMatrix(): void {
  current?.stopClient();
  current = null;
  currentSession = null;
}
