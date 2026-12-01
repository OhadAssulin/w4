import { app } from "electron";
import type { DesktopConfig } from "../shared/ipc";

export function desktopConfig(): DesktopConfig {
  return {
    apiUrl: trimSlash(process.env.W4_API_URL ?? "http://localhost:8787"),
    homeserverUrl: trimSlash(process.env.W4_HOMESERVER_URL ?? "http://localhost:8008"),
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
