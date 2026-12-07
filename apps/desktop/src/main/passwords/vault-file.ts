// The vault on disk: userData/vault/<account>.json, ciphertext only. Its vault
// key is wrapped by the OS keychain (safeStorage), like the session. One file
// per account (named by a hash of the Matrix user id), so signing in as
// someone else on this Mac opens their vault, not yours.
import { app, safeStorage } from "electron";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fromBase64, newVaultKeyBytes, toBase64 } from "@w4/vault";
import type { VaultData } from "./vault-store";

const VaultFile = z.object({
  v: z.literal(1),
  /** The vault key, wrapped by safeStorage (base64). */
  key: z.string().min(1),
  items: z.record(z.string(), z.string()),
});

const dir = () => join(app.getPath("userData"), "vault");
export const vaultPath = (userId: string) => join(dir(), `${createHash("sha256").update(userId).digest("hex").slice(0, 24)}.json`);

export interface LoadedVault {
  key: Uint8Array<ArrayBuffer>;
  data: VaultData;
}

/** The account's vault, or a new empty one (with a new key) if it has none. Throws if the keychain isn't available. */
export async function loadVaultFile(userId: string): Promise<LoadedVault> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error("The keychain isn't available");
  const path = vaultPath(userId);
  if (existsSync(path)) {
    const file = VaultFile.parse(JSON.parse(readFileSync(path, "utf8")));
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(file.key, "base64"));
    return { key: fromBase64(result), data: { items: file.items } };
  }
  const key = newVaultKeyBytes();
  const wrapped = await safeStorage.encryptStringAsync(toBase64(key));
  writeAtomic(path, { v: 1, key: wrapped.toString("base64"), items: {} });
  return { key, data: { items: {} } };
}

function writeAtomic(path: string, file: z.infer<typeof VaultFile>): void {
  mkdirSync(dir(), { recursive: true, mode: 0o700 });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(file), { mode: 0o600 });
  renameSync(tmp, path);
}

/** Writes soon after a change (several changes, one write) and on quit. */
export class VaultWriter {
  private pending: VaultData | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private userId: string) {
    app.on("will-quit", () => this.flush());
  }

  write(data: VaultData): void {
    this.pending = data;
    this.timer ??= setTimeout(() => this.flush(), 250);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const data = this.pending;
    if (!data) return;
    this.pending = null;
    const path = vaultPath(this.userId);
    try {
      const file = VaultFile.parse(JSON.parse(readFileSync(path, "utf8")));
      writeAtomic(path, { ...file, items: data.items });
    } catch (err) {
      console.error("[vault] couldn't save:", (err as Error).message);
    }
  }
}
