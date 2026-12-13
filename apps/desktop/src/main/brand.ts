// The server's brand on the main process's side: the tray, notifications, dialogs,
// the window title, the About panel and the app icon (docs/branding.md). Kept in
// userData/brand.json per server, so a background launch (no UI) names itself right.
// The UI loads its own copy (renderer core/brand.ts).
import { app, BrowserWindow, nativeImage, type NativeImage } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Branding, DEFAULT_BRAND } from "@w4/events";
import { apiRequest } from "./api-proxy";
import { desktopConfig } from "./config";

const file = () => join(app.getPath("userData"), "brand.json");
const listeners = new Set<(b: Branding) => void>();
let current: Branding | null = null;

function readSaved(apiUrl: string): Branding {
  try {
    if (!existsSync(file())) return DEFAULT_BRAND;
    const saved = JSON.parse(readFileSync(file(), "utf8")) as { apiUrl?: unknown; brand?: unknown };
    if (saved.apiUrl !== apiUrl) return DEFAULT_BRAND;
    const parsed = Branding.safeParse(saved.brand);
    return parsed.success ? parsed.data : DEFAULT_BRAND;
  } catch {
    return DEFAULT_BRAND;
  }
}

/** The brand now (the saved one until the server answers). */
export function brand(): Branding {
  current ??= readSaved(desktopConfig().apiUrl);
  return current;
}

/** "W4", or the server's own name. */
export const brandName = (): string => brand().name;

export function onBrandChange(cb: (b: Branding) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * The app's icon: the brand's, else W4's (build/icon.png) when running unpackaged. A packaged
 * app without a brand icon keeps the one it was built with (null).
 */
export function appIcon(b: Branding = brand()): NativeImage | null {
  if (b.icon) {
    const icon = nativeImage.createFromDataURL(b.icon);
    if (!icon.isEmpty()) return icon;
  }
  if (app.isPackaged) return null;
  const w4 = nativeImage.createFromPath(join(app.getAppPath(), "build", "icon.png"));
  return w4.isEmpty() ? null : w4;
}

/** Windows and Linux: every window (and so the taskbar) shows the app icon. Once, before the first window. */
export function installWindowIcons(): void {
  if (process.platform === "darwin") return;
  app.on("browser-window-created", (_e, win) => {
    const icon = appIcon();
    if (icon) win.setIcon(icon);
  });
}

/** The About panel's name, and the app icon: the Dock's on macOS, every window's elsewhere. Call once the app is ready. */
export function applyBrandToApp(b: Branding = brand()): void {
  app.setAboutPanelOptions?.({ applicationName: b.fullName, applicationVersion: app.getVersion() });
  const icon = appIcon(b);
  if (!icon) return;
  if (process.platform === "darwin") app.dock?.setIcon(icon);
  else for (const win of BrowserWindow.getAllWindows()) win.setIcon(icon);
}

function set(next: Branding, apiUrl: string): void {
  try {
    writeFileSync(file(), JSON.stringify({ apiUrl, brand: next }));
  } catch {
    // Not saved: the next launch starts from W4's until the server answers.
  }
  if (JSON.stringify(next) === JSON.stringify(brand())) return;
  current = next;
  if (app.isReady()) applyBrandToApp(next);
  for (const cb of listeners) cb(next);
}

/** Asks the server for its brand. Offline, the saved one stays; a server without branding is W4. */
export async function refreshBrand(): Promise<void> {
  const { apiUrl } = desktopConfig();
  const res = await apiRequest(apiUrl, { method: "GET", path: "/branding" });
  if (res.status === 404) return set(DEFAULT_BRAND, apiUrl);
  if (res.status !== 200) return;
  try {
    const parsed = Branding.safeParse(JSON.parse(res.text));
    if (parsed.success) set(parsed.data, apiUrl);
  } catch {
    // Not JSON: keep what we have.
  }
}
