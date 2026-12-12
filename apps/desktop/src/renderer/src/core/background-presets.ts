// Conversation backgrounds: the presets, and setting one in w4.backgrounds. Pure (unit tested).
import { isBackgroundValue, NO_BACKGROUND, type RoomBackgrounds } from "@w4/events";

export interface BackgroundPreset {
  id: string;
  label: string;
  /** CSS `background`, mixed with the theme's own so it works in light and dark. */
  css: string;
  /** Its swatch in the picker: bolder, so the choices tell apart at a glance. */
  swatch: string;
}

const tint = (hex: string, pct = 16) => `color-mix(in srgb, ${hex} ${pct}%, var(--w4-bg))`;
const gradient = (a: string, b: string, pct = 24) => `linear-gradient(160deg, ${tint(a, pct)}, ${tint(b, pct)})`;
const ink = (pct: number) => `color-mix(in srgb, var(--w4-ink) ${pct}%, transparent)`;
const dots = (pct: number, size: number) => `radial-gradient(${ink(pct)} 1px, transparent 1.6px) 0 0 / ${size}px ${size}px, var(--w4-bg)`;
const grid = (pct: number, size: number) =>
  `linear-gradient(${ink(pct)} 1px, transparent 1px) 0 0 / ${size}px ${size}px, linear-gradient(90deg, ${ink(pct)} 1px, transparent 1px) 0 0 / ${size}px ${size}px, var(--w4-bg)`;
const colour = (id: string, label: string, hex: string, pct = 16) => ({ id, label, css: tint(hex, pct), swatch: tint(hex, 55) });
const blend = (id: string, label: string, a: string, b: string) => ({ id, label, css: gradient(a, b), swatch: gradient(a, b, 60) });

export const BACKGROUNDS: BackgroundPreset[] = [
  colour("sand", "Sand", "#e9c46a"),
  colour("peach", "Peach", "#f4a261"),
  colour("rose", "Rose", "#e5989b"),
  colour("lavender", "Lavender", "#9d8df1"),
  colour("sky", "Sky", "#6fb1fc"),
  colour("mint", "Mint", "#52b788"),
  colour("sage", "Sage", "#8a9a5b"),
  colour("slate", "Slate", "#6c7a89", 20),
  blend("dawn", "Dawn", "#f4a261", "#9d8df1"),
  blend("ocean", "Ocean", "#6fb1fc", "#52b788"),
  blend("dusk", "Dusk", "#9d8df1", "#e5989b"),
  blend("meadow", "Meadow", "#52b788", "#e9c46a"),
  { id: "dots", label: "Dots", css: dots(13, 18), swatch: dots(40, 6) },
  { id: "grid", label: "Grid", css: grid(6, 24), swatch: grid(22, 7) },
];

export const presetById = (id: string | undefined) => BACKGROUNDS.find((b) => b.id === id);

/** Pure: the backgrounds with this room's set (a preset id or mxc://) or cleared (null). */
export function withBackground(all: RoomBackgrounds, roomId: string, value: string | null): RoomBackgrounds {
  const next = { ...all };
  if (value) next[roomId] = value;
  else delete next[roomId];
  return next;
}


/** Whose background a conversation shows: the one you chose, or the one it has for everyone. */
export type BackgroundSource = "mine" | "room";

/**
 * Pure: the background to draw. Yours wins ("none" turns the room's off for
 * you); otherwise the room's, if W4 can draw it.
 */
export function effectiveBackground(mine: string | undefined, room: string | undefined): { value: string; source: BackgroundSource } | null {
  if (mine === NO_BACKGROUND) return null;
  if (mine) return { value: mine, source: "mine" };
  return room && isBackgroundValue(room) ? { value: room, source: "room" } : null;
}
