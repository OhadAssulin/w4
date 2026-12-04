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

export async function loadSession(): Promise<StoredSession | null> {
  if (memory) return memory;
  const path = file();
  if (!existsSync(path) || !(await safeStorage.isAsyncEncryptionAvailable())) return null;
  try {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(readFileSync(path));
    memory = StoredSessionSchema.parse(JSON.parse(result));
    // The keychain key changed (rotated, or a stronger one): store it under the new one.
    if (shouldReEncrypt) await write(memory);
    return memory;
  } catch {
    return null;
  }
}

async function write(session: StoredSession): Promise<void> {
  writeFileSync(file(), await safeStorage.encryptStringAsync(JSON.stringify(session)), { mode: 0o600 });
}

export async function saveSession(session: StoredSession): Promise<void> {
  memory = session;
  // Without OS encryption we keep the session in memory only (sign in again next launch).
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
  await write(session);
}

export function clearSession(): void {
  memory = null;
  rmSync(file(), { force: true });
}
