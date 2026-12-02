// Content Security Policies and webContents hardening.
import { shell, type WebContents } from "electron";
import type { DesktopConfig } from "../shared/ipc";
import { isRendererUrl } from "./config";

/** "ws://host:8080/livekit/sfu" → ["ws://host:8080", "http://host:8080"] (LiveKit also probes over http). */
function callOrigins(callsUrl: string): string[] {
  try {
    const { host, protocol } = new URL(callsUrl);
    const secure = protocol === "wss:" || protocol === "https:";
    return [`${secure ? "wss" : "ws"}://${host}`, `${secure ? "https" : "http"}://${host}`];
  } catch {
    return [];
  }
}

export function uiCsp(config: Pick<DesktopConfig, "homeserverUrl" | "callsUrl">, dev: boolean): string {
  // The Web4 API is reached through the main process; the UI talks to Matrix and LiveKit directly.
  const connect = [...new Set(["'self'", config.homeserverUrl, ...callOrigins(config.callsUrl)])];
  if (dev) connect.push("ws://localhost:*", "http://localhost:*");
  return [
    "default-src 'none'",
    `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "frame-src w4app:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

const DOMAIN = /^https:\/\/(\*\.)?[a-z0-9.-]+(:\d{1,5})?$/i;

/** CSP for an app document: no network unless the card declares domains. */
export function appCsp(connectDomains: string[], resourceDomains: string[]): string {
  const res = resourceDomains.filter((d) => DOMAIN.test(d)).join(" ");
  const connect = connectDomains.filter((d) => DOMAIN.test(d)).join(" ") || "'none'";
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${res}`.trim(),
    `style-src 'unsafe-inline' ${res}`.trim(),
    `img-src data: blob: ${res}`.trim(),
    `font-src data: ${res}`.trim(),
    `media-src data: blob: ${res}`.trim(),
    `connect-src ${connect}`,
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

export function isWebUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** The UI window never navigates away; links open in the system browser. */
export function hardenUi(contents: WebContents): void {
  contents.on("will-navigate", (event, url) => {
    if (isRendererUrl(url)) return;
    event.preventDefault();
    if (isWebUrl(url)) void shell.openExternal(url);
  });
  contents.on("will-frame-navigate", (details) => {
    if (details.isMainFrame) return;
    const url = details.url;
    if (url.startsWith("w4app:") || url === "about:blank" || url === "about:srcdoc") return;
    details.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
}
