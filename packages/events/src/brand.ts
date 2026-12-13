// Branding: the product name, logo and accent colours a server presents its apps with.
// The API reads them from its brand folder (~/.w4/brand by default) and serves them at
// GET /branding; with nothing there, everything is the W4 brand. See docs/branding.md.
import { z } from "zod";

/** "#rrggbb" (or "#rgb"). */
export const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export const Branding = z.object({
  /** Short product name, used in sentences: "Welcome to W4.", "Sign out of W4?". */
  name: z.string().min(1).max(40),
  /** Full product name for the About panel, e.g. "W4 Agentic Browser". */
  fullName: z.string().min(1).max(80),
  /** The logo's tooltip, or null for none. */
  tagline: z.string().max(120).nullable(),
  /** Logo on light themes, as a data: URL (svg, png, webp or jpeg). Null = the built-in mark. */
  logo: z.string().nullable(),
  /** Logo on the dark theme; null = `logo`. */
  logoDark: z.string().nullable(),
  /** Square app icon as a data: URL (png or jpeg): the macOS Dock icon. */
  icon: z.string().nullable(),
  /** Accent colour on light themes ("#rrggbb"); null = the theme's own. */
  accent: z.string().regex(HEX_COLOR_RE).nullable(),
  /** Accent colour on the dark theme; null = derived from `accent`. */
  accentDark: z.string().regex(HEX_COLOR_RE).nullable(),
});
export type Branding = z.infer<typeof Branding>;

export const DEFAULT_BRAND: Branding = {
  name: "W4",
  fullName: "W4 Agentic Browser",
  tagline: "Unfucking The Browsing Experience",
  logo: null,
  logoDark: null,
  icon: null,
  accent: null,
  accentDark: null,
};

/** Is this the stock W4 brand (so the built-in mark, not a monogram, stands for it)? */
export const isDefaultBrand = (b: Pick<Branding, "name" | "logo">) => b.logo === null && b.name === DEFAULT_BRAND.name;

/** "Blue Sky" → "BS", "Acme" → "A": the letters on a logo-less brand's tile. */
export function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((w) => [...w][0]) : [...(words[0] ?? "")].slice(0, 2);
  return letters.join("").toUpperCase() || "?";
}
