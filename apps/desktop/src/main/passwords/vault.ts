// The signed-in account's vault (null while no one is signed in, or without a
// keychain). Opened on first use; a different account signing in gets its own.
// Signing out leaves the file (encrypted, per account): until sync exists
// (docs/plan/passwords/3-sync.md) this device holds the only copy.
import { openVaultKey } from "@w4/vault";
import { loadSession } from "../session-store";
import { loadVaultFile, VaultWriter } from "./vault-file";
import { VaultStore } from "./vault-store";

let opened: { userId: string; store: Promise<VaultStore | null> } | null = null;
const openers = new Set<(store: VaultStore) => void>();

/** `cb` runs for every vault that opens (the IPC uses it to tell the UI about changes). */
export function onVaultOpen(cb: (store: VaultStore) => void): void {
  openers.add(cb);
}

export async function currentVault(): Promise<VaultStore | null> {
  const session = await loadSession();
  if (!session) return null;
  if (opened?.userId !== session.userId) opened = { userId: session.userId, store: open(session.userId) };
  return opened.store;
}

async function open(userId: string): Promise<VaultStore | null> {
  try {
    const { key, data } = await loadVaultFile(userId);
    const writer = new VaultWriter(userId);
    const store = await VaultStore.open(await openVaultKey(key), userId, data, (d) => writer.write(d));
    for (const cb of openers) cb(store);
    return store;
  } catch (err) {
    console.error("[vault] couldn't open:", (err as Error).message);
    return null;
  }
}
