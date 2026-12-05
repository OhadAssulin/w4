// The phone's status bar (and Android's navigation bar) in W4's theme: light
// icons on the Dark theme, dark ones on the light themes, and on Android the
// strip behind the bars in the header's colour (the W4Window plugin).
import { Capacitor, registerPlugin } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

const Window = registerPlugin<{ setColors(o: { background: string }): Promise<void> }>("W4Window");

/** #rrggbb → is it a light colour? */
function isLight(hex: string): boolean {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return true;
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

export function followTheme(): void {
  let last = "";
  const apply = () => {
    const color = getComputedStyle(document.documentElement).getPropertyValue("--w4-header").trim();
    if (!/^#[0-9a-f]{6}$/i.test(color) || color === last) return;
    last = color;
    if (Capacitor.isPluginAvailable("W4Window")) void Window.setColors({ background: color }).catch(() => undefined);
    else if (Capacitor.getPlatform() === "ios") void StatusBar.setStyle({ style: isLight(color) ? Style.Light : Style.Dark }).catch(() => undefined);
  };
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  apply();
}
