// window.w4.ai on iPhone and Android: the AiBridge the desktop's main process provides (main/ai/ipc.ts), with
// the same core (main/ai/core.ts). The record, keys included, lives in the Keychain / Android Keystore; requests
// go from this web view straight to OpenAI or Anthropic, streaming (both accept browser requests). There's no
// device setup on a phone. Harness builds point every API at the Mac's harness server (/llm, a fake model).
import { Preferences } from "@capacitor/preferences";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import type { AiEvent } from "@w4/ai";
import type { AiBridge, AiState } from "../../../desktop/src/shared/ai";
import { AiCore } from "../../../desktop/src/main/ai/core";
import type { StoredAi } from "../../../desktop/src/main/ai/state";
import { HARNESS_URL } from "./harness";
import { loadSession } from "./session";

const KEY = "w4.ai";
const INSTALLED = "w4.ai.installed";

/**
 * Keychain items outlive the app (on iPhone they survive uninstalling it), Preferences don't: on the first
 * launch of an install, a record left by an earlier one (its keys, choices, "seen" notes) is dropped, as
 * the session is (session.ts).
 */
let checked: Promise<void> | null = null;
function forgetPreviousInstall(): Promise<void> {
  checked ??= (async () => {
    if ((await Preferences.get({ key: INSTALLED })).value) return;
    await SecureStorage.remove(KEY).catch(() => undefined);
    await Preferences.set({ key: INSTALLED, value: String(Date.now()) });
  })();
  return checked;
}

function listeners<T>() {
  const set = new Set<(v: T) => void>();
  return {
    emit: (v: T) => set.forEach((cb) => cb(v)),
    on(cb: (v: T) => void) {
      set.add(cb);
      return () => void set.delete(cb);
    },
  };
}

const storage = {
  async load(): Promise<unknown> {
    await forgetPreviousInstall();
    const value = await SecureStorage.get(KEY).catch(() => null);
    return typeof value === "string" ? JSON.parse(value) : value;
  },
  async save(data: StoredAi): Promise<void> {
    await SecureStorage.set(KEY, JSON.stringify(data));
  },
};

export function createAi(): AiBridge {
  const changed = listeners<AiState>();
  const events = listeners<AiEvent>();
  const core = AiCore.open({
    storage,
    fetch: (url, init) => fetch(url, init),
    account: async () => (await loadSession())?.userId ?? null,
    browser: true,
    baseOverride: HARNESS_URL ? `${HARNESS_URL}/llm` : null,
    onChange: changed.emit,
    onEvent: events.emit,
  });
  return {
    state: async () => (await core).refresh(),
    onChange: changed.on,
    setEnabled: async (on) => (await core).setEnabled(on),
    detect: async () => (await core).detect(),
    test: async () => (await core).test(),
    setSource: async (source) => (await core).setSource(source),
    setKey: async (vendor, key) => (await core).setKey(vendor, key),
    removeKey: async (vendor) => (await core).removeKey(vendor),
    setModel: async (choice) => (await core).setModel(choice),
    setPrefs: async (patch) => (await core).setPrefs(patch),
    noteSeen: async (host) => (await core).noteSeen(host),
    run: (id, task) => void core.then((c) => c.run(id, task)),
    cancel: (id) => void core.then((c) => c.cancel(id)),
    onEvent: events.on,
  };
}
