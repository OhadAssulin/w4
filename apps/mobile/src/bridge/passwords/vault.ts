// The signed-in account's W4 Passwords vault on this phone: the vault key in the
// Keychain / Android Keystore (secure storage), the items sealed with it
// (@w4/vault, the desktop's format) in Preferences. Opened on first use; another
// account signing in gets its own. Like the desktop, until sync exists
// (docs/plan/passwords/3-sync.md) this phone holds its only copy.
import { Preferences } from "@capacitor/preferences";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { fromBase64, newVaultKeyBytes, openVaultKey, toBase64 } from "@w4/vault";
import { VaultStore, type VaultData } from "../../../../desktop/src/main/passwords/vault-store";
import { loadSession } from "../session";

const keyName = (userId: string) => `w4.vault.key.${userId}`;
const dataName = (userId: string) => `w4.vault.${userId}`;

let opened: { userId: string; store: Promise<VaultStore | null> } | null = null;
const openers = new Set<(store: VaultStore) => void>();

/** `cb` runs for every vault that opens (the bridge tells the UI about its changes). */
export function onVaultOpen(cb: (store: VaultStore) => void): void {
  openers.add(cb);
}

export async function currentVault(): Promise<VaultStore | null> {
  const session = await loadSession();
  if (!session) return null;
  if (opened?.userId !== session.userId) opened = { userId: session.userId, store: open(session.userId) };
  return opened.store;
}

async function vaultKey(userId: string): Promise<Uint8Array<ArrayBuffer>> {
  const saved = await SecureStorage.get(keyName(userId)).catch(() => null);
  if (typeof saved === "string" && saved) return fromBase64(saved);
  const raw = newVaultKeyBytes();
  await SecureStorage.set(keyName(userId), toBase64(raw));
  return raw;
}

async function open(userId: string): Promise<VaultStore | null> {
  try {
    const data = JSON.parse((await Preferences.get({ key: dataName(userId) })).value ?? "null") as VaultData | null;
    const persist = (d: VaultData) => void Preferences.set({ key: dataName(userId), value: JSON.stringify(d) });
    const store = await VaultStore.open(await openVaultKey(await vaultKey(userId)), userId, data ?? { items: {} }, persist);
    for (const cb of openers) cb(store);
    return store;
  } catch (err) {
    console.error("[vault] couldn't open:", (err as Error).message);
    return null;
  }
}
