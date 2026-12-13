// A brand's accent colours as theme variables (styles/themes.css), laid over every
// theme: the light themes take `accent`, Dark takes `accentDark` (or a lighter
// `accent`). Tints are mixed with the theme's own background, so they sit right on each.
import type { Branding } from "@w4/events";

const mix = (color: string, pct: number, base = "var(--w4-bg)") => `color-mix(in srgb, ${color} ${pct}%, ${base})`;

function accentVars(a: string, dark: boolean): Record<string, string> {
  const strong = dark ? mix(a, 70, "white") : mix(a, 80, "black");
  return {
    "--w4-accent": a,
    "--w4-accent-strong": strong,
    "--w4-accent-link": a,
    "--w4-accent-bar": a,
    "--w4-accent-icon": mix(a, 70, "var(--w4-muted)"),
    "--w4-accent-soft": mix(a, 55),
    "--w4-lavender": mix(a, dark ? 16 : 10),
    "--w4-lavender-line": mix(a, dark ? 28 : 18),
    "--w4-lavender-row": mix(a, dark ? 20 : 14),
    "--w4-lavender-card": mix(a, dark ? 8 : 5),
    "--w4-lavender-card-line": mix(a, dark ? 36 : 30),
    "--w4-lavender-tile": mix(a, dark ? 22 : 12),
    "--w4-chip-line": mix(a, dark ? 28 : 18),
    "--w4-chip-ink": strong,
    "--w4-send": mix(a, dark ? 30 : 20),
    "--w4-cta": a,
    "--w4-cta-hover": strong,
    "--w4-logo-ring": a,
    "--w4-logo-dot": a,
    "--w4-focus": `0 0 0 3px ${mix(a, 28, "transparent")}`,
  };
}

/** Your own bubbles are the accent in New and Dark (Classic keeps its pale ones). */
const bubbleVars = (a: string, dark: boolean): Record<string, string> => ({
  "--w4-bubble-out": dark ? mix(a, 55) : a,
  "--w4-bubble-out-accent": mix(a, 60, "white"),
});

const block = (selector: string, vars: Record<string, string>) =>
  `${selector} {\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}`;

/** The stylesheet, or "" when the brand keeps the themes' colours. */
export function brandCss(b: Pick<Branding, "accent" | "accentDark">): string {
  const light = b.accent;
  const dark = b.accentDark ?? (light ? mix(light, 60, "white") : null);
  const out: string[] = [];
  // html[…] outranks themes.css's [data-theme] rules; Dark comes last to win over the light block.
  if (light) {
    out.push(block("html[data-theme]", accentVars(light, false)));
    out.push(block(`html[data-theme="new"]`, bubbleVars(light, false)));
  }
  if (dark) out.push(block(`html[data-theme="dark"]`, { ...accentVars(dark, true), ...bubbleVars(dark, true) }));
  return out.join("\n");
}
