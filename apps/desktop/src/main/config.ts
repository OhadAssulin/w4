import { app } from "electron";
import type { DesktopConfig } from "../shared/ipc";
import { callsUrlFor } from "../shared/server-url";
import { savedServer } from "./server-setting";

export function desktopConfig(): DesktopConfig {
  // A chosen server is one origin: the API at /, Matrix at /_matrix (infra/caddy).
  const server = savedServer();
  return {
    serverUrl: server,
    apiUrl: trimSlash(process.env.W4_API_URL ?? server ?? "http://localhost:8787"),
    homeserverUrl: trimSlash(process.env.W4_HOMESERVER_URL ?? server ?? "http://localhost:8008"),
    // LiveKit signalling for calls: through the server's entry point, or straight to it locally.
    callsUrl: trimSlash(process.env.W4_CALLS_URL ?? (server ? callsUrlFor(server) : "ws://localhost:7880")),
    platform: process.platform,
    appVersion: app.getVersion(),
    harness: Boolean(process.env.W4_SCREENSHOT),
    dev: Boolean(process.env.ELECTRON_RENDERER_URL),
  };
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/** The UI origin: Vite's dev server in development, the app:// protocol in production. */
export function rendererUrl(): string {
  return process.env.ELECTRON_RENDERER_URL ?? "app://web4/index.html";
}

export function isRendererUrl(url: string): boolean {
  const base = process.env.ELECTRON_RENDERER_URL;
  if (base) return url.startsWith(new URL(base).origin);
  return url.startsWith("app://web4/");
}
