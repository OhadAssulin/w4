// Design tokens for Web4 apps, measured from the Web4 demo (see docs/plan/design-system.md).
// Calm, warm, editorial: warm off-white, hairline borders, muted purple accent,
// lavender for selection. Every colour is light-dark(light, dark): the host
// theme (data-theme, set by the runtime) wins, otherwise the OS preference.
//
// Note: the CSS is minified by stripping whitespace around `{}:;,>`, so never
// write a descendant selector followed by a pseudo-class (".a :hover").

export const W4_TOKENS_CSS = `
:root {
  color-scheme: light dark;
  --bg: light-dark(#f7f5f2, #17131f);
  --surface: light-dark(#ffffff, #1e1a27);
  --surface-2: light-dark(#f5f3f6, #262131);
  --ink: light-dark(#25222c, #ece8f1);
  --ink-strong: light-dark(#292630, #f5f2f8);
  --muted: light-dark(#534b5d, #b3abbf);
  --faint: light-dark(#857d8e, #8c8498);
  --line: light-dark(#e7e3e9, #332d3f);
  --line-strong: light-dark(#d9d3dd, #433b51);
  --accent: light-dark(#6b5590, #a48dd0);
  --accent-hover: light-dark(#5c4880, #b6a2dc);
  --accent-ink: light-dark(#4f4170, #cfc1ea);
  --on-accent: light-dark(#ffffff, #17131f);
  --lav: light-dark(#f1edf7, #2a2338);
  --lav-strong: light-dark(#e7e0f1, #342b46);
  --lav-line: light-dark(#d6cbe6, #4a3f62);
  --warm: light-dark(#f8efe5, #2c241d);
  --warm-line: light-dark(#ecdcc9, #45372a);
  --warm-ink: light-dark(#6e573f, #e2c7a8);
  --note: light-dark(#f3f1f5, #241f2e);
  --good: light-dark(#3d7a59, #7fc49c);
  --warn: light-dark(#a2622a, #e0a56b);
  --bad: light-dark(#b0453c, #e58a80);
  --hero: light-dark(#2a2238, #120e19);
  --ring: light-dark(rgba(107, 85, 144, 0.35), rgba(164, 141, 208, 0.45));
  --font: "DM Sans Variable", "DM Sans", -apple-system, system-ui, "Segoe UI", sans-serif;
  --serif: "Newsreader Variable", "Newsreader", "Iowan Old Style", Charter, Georgia, serif;
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
  --r-sm: 6px;
  --r: 10px;
  --i-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E");
  --i-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
}
:root[data-theme=light] { color-scheme: light; }
:root[data-theme=dark] { color-scheme: dark; }
`;
