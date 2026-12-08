// App AI in the desktop's main process: the core with Electron's network stack (net.fetch: the OS trust store
// and the system proxy, so a TLS-inspecting proxy works), the record under safeStorage (ai.bin), and Claude
// Code's settings for this Mac's setup. Keys and tokens stay here; the UI gets AiState and streamed events.

import { app, net, safeStorage } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AiEvent, Fetch } from "@w4/ai";
import type { AiState } from "../../shared/ai";
import { loadSession } from "../session-store";
import { AiCore, type AiStorage } from "./core";
import { deviceAccess, settingsFile } from "./detect";
import type { StoredAi } from "./state";

function file(): string {
  const suffix = process.env.ELECTRON_RENDERER_URL ? ".dev" : "";
  return join(app.getPath("userData"), `ai${suffix}.bin`);
}

/** Encrypted with the OS keychain; without it, kept in memory only (keys are asked for again next launch). */
function safeStorageStore(): AiStorage {
  let memory: StoredAi | null = null;
  return {
    async load() {
      if (memory) return memory;
      const path = file();
      if (!existsSync(path) || !(await safeStorage.isAsyncEncryptionAvailable())) return null;
      const { result } = await safeStorage.decryptStringAsync(readFileSync(path));
      return JSON.parse(result) as unknown;
    },
    async save(data) {
      memory = data;
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
      writeFileSync(file(), await safeStorage.encryptStringAsync(JSON.stringify(data)), { mode: 0o600 });
    },
  };
}

const netFetch: Fetch = (url, init) => net.fetch(url, init);

/**
 * Dev and harness runs may point W4 at a fake model server: W4_AI_BASE_URL for every API, W4_AI_SETTINGS for a
 * fixture settings file. Packaged, normal runs ignore both.
 */
export async function openAiService(opts: { testing: boolean; onChange(state: AiState): void; onEvent(event: AiEvent): void }): Promise<AiCore> {
  const override = (opts.testing && process.env.W4_AI_BASE_URL?.replace(/\/+$/, "")) || null;
  return AiCore.open({
    storage: safeStorageStore(),
    fetch: netFetch,
    account: async () => (await loadSession())?.userId ?? null,
    device: deviceAccess(settingsFile(process.env, opts.testing)),
    baseOverride: override,
    onChange: opts.onChange,
    onEvent: opts.onEvent,
  });
}
