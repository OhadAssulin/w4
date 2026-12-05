// The Matrix session (access token, crypto store key) lives in the iOS Keychain
// (on Android, encrypted with a key in the Android Keystore). Keychain items
// survive uninstalling the app while its crypto store (IndexedDB) doesn't, so a
// session from a previous install is dropped on the first launch.
import { Preferences } from "@capacitor/preferences";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import type { StoredSession } from "../../../desktop/src/shared/ipc";

const KEY = "w4.session";
const INSTALLED = "w4.installed";

let checked: Promise<void> | null = null;
function forgetPreviousInstall(): Promise<void> {
  checked ??= (async () => {
    if ((await Preferences.get({ key: INSTALLED })).value) return;
    await SecureStorage.remove(KEY).catch(() => undefined);
    await Preferences.set({ key: INSTALLED, value: String(Date.now()) });
  })();
  return checked;
}

export async function loadSession(): Promise<StoredSession | null> {
  await forgetPreviousInstall();
  try {
    const value = await SecureStorage.get(KEY);
    if (typeof value !== "string") return (value as StoredSession | null) ?? null;
    return JSON.parse(value) as StoredSession;
  } catch {
    return null;
  }
}

export async function saveSession(session: StoredSession): Promise<void> {
  await SecureStorage.set(KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  await SecureStorage.remove(KEY).catch(() => undefined);
}
