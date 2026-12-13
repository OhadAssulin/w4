// window.w4 for iPhone and Android: the same contract the desktop preload
// provides (shared/ipc.ts W4Bridge), implemented with Capacitor and W4's native
// plugins (WebTabs, W4Notify: native/*.swift on iPhone, native/android on Android).
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { DeepLink, ServerSetResult, W4Bridge } from "../../../desktop/src/shared/ipc";
import { parseDeepLink } from "../../../desktop/src/main/deeplinks";
import { isW4Server, normalizeServerUrl } from "../../../desktop/src/shared/server-url";
import { apiClient } from "./api";
import { registerAppDocument, releaseAppDocument } from "./app-documents";
import { loadConfig, saveServer } from "./config";
import { notifications } from "./notify";
import { createOldWeb } from "./oldweb";
import { createAreaViews } from "./area-views";
import { saveFile } from "./files";
import { createPasswords } from "./passwords";
import { createAi } from "./ai";
import { clearSession, loadSession, saveSession } from "./session";
import { readBrandCache } from "@/core/brand-cache";

export async function installBridge(): Promise<void> {
  // Independent native reads: the server choice, and the saved website tabs.
  const [config, oldWeb] = await Promise.all([loadConfig(), createOldWeb()]);
  const api = apiClient(config.apiUrl);
  const pendingLinks: DeepLink[] = [];
  let onLink: ((l: DeepLink) => void) | null = null;
  const deliver = (raw: string) => {
    const link = parseDeepLink(raw);
    if (!link) return;
    if (onLink) onLink(link);
    else pendingLinks.push(link);
  };
  void App.addListener("appUrlOpen", ({ url }) => deliver(url));
  void App.getLaunchUrl().then((l) => l?.url && deliver(l.url));

  const bridge: W4Bridge = {
    config,
    session: { load: loadSession, save: saveSession, clear: clearSession },
    api: { request: api.request, openEvents: api.openEvents, closeEvents: api.closeEvents, onEvent: api.onEvent },
    async setServer(url): Promise<ServerSetResult> {
      const origin = url === null ? null : normalizeServerUrl(url);
      if (url !== null && !origin) return { ok: false, error: "That doesn't look like a server address." };
      if (origin && !(await isW4Server(origin))) return { ok: false, error: `Couldn't reach a ${readBrandCache().name} server at ${origin}. Check the address and that you're on the same network.` };
      await saveServer(origin);
      await clearSession();
      setTimeout(() => window.location.reload(), 100);
      return { ok: true, restart: "auto" };
    },
    onDeepLink(cb) {
      onLink = cb;
      for (const l of pendingLinks.splice(0)) cb(l);
      return () => {
        if (onLink === cb) onLink = null;
      };
    },
    // Phones give no quit event; going to the background is the last chance to flush.
    onBeforeQuit(cb) {
      const sub = App.addListener("pause", () => void cb());
      return () => void sub.then((s) => s.remove());
    },
    openExternal: async (url) => {
      window.open(url, "_blank");
    },
    saveFile,
    // Notifications while W4 runs (the W4Notify plugin); when it isn't running they need APNs / FCM.
    ...notifications(),
    onFocusChange(cb) {
      const sub = App.addListener("appStateChange", ({ isActive }) => cb(isActive));
      return () => void sub.then((s) => s.remove());
    },
    // Android's back gesture: one step back in W4; at the conversation list W4 goes
    // to the background (like other apps), still signed in and syncing.
    onSystemBack(cb) {
      if (Capacitor.getPlatform() !== "android") return () => undefined;
      const sub = App.addListener("backButton", () => {
        if (!cb()) void App.minimizeApp();
      });
      return () => void sub.then((s) => s.remove());
    },
    // A phone app already has the whole screen.
    window: {
      setFullScreen: () => undefined,
      setTrafficLights: () => undefined,
      onFullScreenChange: () => () => undefined,
    },
    apps: { register: async (doc) => registerAppDocument(doc), release: releaseAppDocument },
    oldWeb,
    // W4 Passwords: the vault on this phone, autofill in website tabs.
    passwords: createPasswords(),
    // App AI: your own model through an API key, from this phone.
    ai: createAi(),
    // Only with a native build that has the area methods (an older one shows "Open the website").
    ...(Capacitor.isPluginAvailable("WebTabs") ? { areaViews: createAreaViews() } : {}),
  };
  window.w4 = bridge;
}
