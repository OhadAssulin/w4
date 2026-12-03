// Soft tints for avatars and site tiles. Each hue is mixed with the theme's
// surface, so the same tint reads as pastel in light themes and muted in dark.

const HUES = {
  sage: "#5f8a68",
  peach: "#c07a45",
  blue: "#4f74a3",
  olive: "#8f8a3e",
  lilac: "#8a6aa8",
  teal: "#3f8a86",
  rose: "#b4646e",
} as const;

export type TintName = keyof typeof HUES;
const ORDER = Object.keys(HUES) as TintName[];

export function hashTint(seed: string): TintName {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return ORDER[Math.abs(h) % ORDER.length] ?? "blue";
}

export function tintStyle(name: TintName): { background: string; color: string } {
  const hue = HUES[name];
  return {
    background: `color-mix(in srgb, ${hue} 22%, var(--w4-surface))`,
    color: `color-mix(in srgb, ${hue} 78%, var(--w4-ink))`,
  };
}
