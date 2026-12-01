// Session persistence: the Matrix access token and crypto store key are
// encrypted with the OS keychain (safeStorage) before touching disk.
import { app, safeStorage } from "electron";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { StoredSession } from "../shared/ipc";

export const StoredSessionSchema = z.object({
  userId: z.string().regex(/^@[^:]+:.+$/),
  deviceId: z.string().min(1).max(64),
  accessToken: z.string().min(1).max(4096),
  homeserverUrl: z.string().url(),
  storageKey: z.string().min(16).max(128),
});

function file(): string {
  const suffix = process.env.ELECTRON_RENDERER_URL ? ".dev" : "";
  return join(app.getPath("userData"), `session${suffix}.bin`);
}

let memory: StoredSession | null = null;

export function loadSession(): StoredSession | null {
  if (memory) return memory;
  const path = file();
  if (!existsSync(path) || !safeStorage.isEncryptionAvailable()) return null;
  try {
    const json = safeStorage.decryptString(readFileSync(path));
    memory = StoredSessionSchema.parse(JSON.parse(json));
    return memory;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  memory = session;
  // Without OS encryption we keep the session in memory only (sign in again next launch).
  if (!safeStorage.isEncryptionAvailable()) return;
  writeFileSync(file(), safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 });
}

export function clearSession(): void {
  memory = null;
  rmSync(file(), { force: true });
}
