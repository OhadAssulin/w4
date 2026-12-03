// Themes: colours come from CSS variables (styles/themes.css) chosen by
// html[data-theme]; New and Dark also use the newer layout (bubbles, a quiet
// composer, sites as tabs). Saved on this device; applied before first paint.
import { useSyncExternalStore } from "react";

export type ThemeId = "new" | "classic" | "dark";
export const THEMES: { id: ThemeId; label: string; description: string }[] = [
  { id: "new", label: "W4", description: "Light, calm navy on cool grey. The default." },
  { id: "dark", label: "Dark", description: "The W4 look for low light." },
  { id: "classic", label: "Classic", description: "The original lavender look." },
];

const KEY = "w4.theme";
const listeners = new Set<() => void>();

function read(): ThemeId {
  try {
    const v = localStorage.getItem(KEY);
    return v === "classic" || v === "dark" || v === "new" ? v : "new";
  } catch {
    return "new";
  }
}

let current: ThemeId = read();

export function applyTheme(id: ThemeId = current): void {
  document.documentElement.dataset.theme = id;
}

export function setTheme(id: ThemeId): void {
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Not persisted: the choice lasts until restart.
  }
  applyTheme(id);
  for (const cb of listeners) cb();
}

export function themeId(): ThemeId {
  return current;
}

/** New and Dark share the newer layout; Classic keeps the original one. */
export const isModern = (id: ThemeId = current) => id !== "classic";

export function useTheme(): { id: ThemeId; modern: boolean } {
  const id = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
  return { id, modern: isModern(id) };
}
