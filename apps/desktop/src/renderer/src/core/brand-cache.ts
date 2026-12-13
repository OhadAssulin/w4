// The last brand a server sent (core/brand.ts), saved in localStorage with that server's
// API URL. Needs nothing else, so the phone's native bridge can name things with it too
// (it runs before window.w4 exists).
import { Branding, DEFAULT_BRAND } from "@w4/events";

const KEY = "w4.brand";

/** The saved brand: `apiUrl`'s if given (another server's counts as none), else whichever is saved. */
export function readBrandCache(apiUrl?: string): Branding {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_BRAND;
    const saved = JSON.parse(raw) as { apiUrl?: unknown; brand?: unknown };
    if (apiUrl !== undefined && saved.apiUrl !== apiUrl) return DEFAULT_BRAND;
    const parsed = Branding.safeParse(saved.brand);
    return parsed.success ? parsed.data : DEFAULT_BRAND;
  } catch {
    return DEFAULT_BRAND;
  }
}

export function writeBrandCache(apiUrl: string, brand: Branding): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ apiUrl, brand }));
  } catch {
    // Not saved: the next start shows W4's until the server answers.
  }
}

/** Forget it (the server changed): the next start is W4 until the new server answers. */
export function clearBrandCache(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing saved anyway.
  }
}
