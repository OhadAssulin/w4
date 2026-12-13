// The server's brand (GET /branding): its name in every sentence, its logo and accent
// colours. Kept per server in localStorage, so the app starts with the right brand
// before (or without) the network; the W4 brand until a server says otherwise.
import { useSyncExternalStore } from "react";
import { Branding, DEFAULT_BRAND } from "@w4/events";
import { clearBrandCache, readBrandCache, writeBrandCache } from "./brand-cache";
import { brandCss } from "./brand-css";
import { bridge, config } from "./config";

const STYLE_ID = "w4-brand";
const listeners = new Set<() => void>();

function readCache(): Branding {
  const saved = readBrandCache(config.apiUrl);
  // Another server's (it was switched): drop it, so nothing reads it by mistake.
  if (saved === DEFAULT_BRAND) clearBrandCache();
  return saved;
}

let current: Branding = readCache();

/** The brand now (for code outside React; components use useBrand). */
export const brand = (): Branding => current;
/** The product's name, e.g. "W4", for sentences built outside React. */
export const brandName = (): string => current.name;

export function useBrand(): Branding {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

/** The window's title and the accent colours. Runs before first paint (cached brand) and on every change. */
export function applyBrand(b: Branding = current): void {
  document.title = b.name;
  let style = document.getElementById(STYLE_ID);
  const css = brandCss(b);
  if (!css) return style?.remove();
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = css;
}

function set(next: Branding): void {
  writeBrandCache(config.apiUrl, next);
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  applyBrand(next);
  for (const cb of listeners) cb();
}

/** Asks the server for its brand. Offline, the cached one stays; a server without branding is W4. */
export async function loadBrand(): Promise<void> {
  try {
    const res = await bridge.api.request({ method: "GET", path: "/branding", token: null });
    if (res.status === 404) return set(DEFAULT_BRAND);
    if (res.status !== 200) return;
    const parsed = Branding.safeParse(JSON.parse(res.text));
    if (parsed.success) set(parsed.data);
    else console.warn("[brand] the server's branding has an unexpected shape", parsed.error.issues);
  } catch (err) {
    console.warn("[brand] couldn't load the server's branding:", err);
  }
}
