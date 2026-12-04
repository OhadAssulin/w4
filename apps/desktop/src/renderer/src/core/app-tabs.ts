// The apps open as tabs in a conversation's right-hand panel. Pure (unit tested).

/** Past this many tabs the oldest one closes. */
export const MAX_APP_TABS = 8;

/** Opens an app as a tab (a new one goes last); past the limit the oldest tab that isn't it closes. */
export function openTab(tabs: readonly string[], id: string): string[] {
  if (tabs.includes(id)) return [...tabs];
  const next = [...tabs, id];
  return next.length > MAX_APP_TABS ? next.slice(next.length - MAX_APP_TABS) : next;
}

/** Closes a tab. If it was the one showing, its right-hand neighbour shows next (else the left one, else none). */
export function closeTab(tabs: readonly string[], active: string | null, id: string): { tabs: string[]; active: string | null } {
  const i = tabs.indexOf(id);
  if (i < 0) return { tabs: [...tabs], active };
  const next = tabs.filter((t) => t !== id);
  if (active !== id) return { tabs: next, active };
  return { tabs: next, active: next[i] ?? next[i - 1] ?? null };
}

/** The tabs to draw: those whose app is still in the conversation, with the one showing always among them. */
export function visibleTabs(tabs: readonly string[] | undefined, active: string | null, exists: (id: string) => boolean): string[] {
  const list = (tabs ?? []).filter(exists);
  if (active && exists(active) && !list.includes(active)) list.push(active);
  return list;
}

/** Where an app lives: in the conversation ("inline") or as a tab in the side panel. Never both. */
export type AppPlace = "inline" | "panel";

/** Where you moved it, else where its agent put it first. */
export function placeOf(card: { displayMode?: string }, moved: AppPlace | undefined): AppPlace {
  return moved ?? (card.displayMode === "inline" ? "inline" : "panel");
}

/** Remembers a move (newest last), forgetting the oldest past `max`. */
export function withPlace(all: Record<string, AppPlace>, id: string, place: AppPlace, max = 500): Record<string, AppPlace> {
  const rest = Object.entries(all).filter(([k]) => k !== id);
  return Object.fromEntries([...rest.slice(Math.max(0, rest.length - max + 1)), [id, place]]);
}

/** Pure: moves saved on this device, ignoring anything malformed. */
export function parsePlaces(raw: string | null): Record<string, AppPlace> {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object") return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, AppPlace] => e[1] === "inline" || e[1] === "panel"));
  } catch {
    return {};
  }
}
