// Where the real window lets the page have the mouse. Electron makes the window's
// drag area from every element with -webkit-app-region (drag adds its box, no-drag
// cuts it out), in document order and whatever is drawn on top: a button over a
// drag region gets no clicks or mouse moves unless it, or an overlay around it, is
// no-drag. The harness clicks through the DOM and would never notice; this lets it.

export type Region = "drag" | "no-drag" | "none";

export function regionAt(x: number, y: number): Region {
  let region: Region = "none";
  for (const el of document.body.querySelectorAll("*")) {
    const value = getComputedStyle(el).getPropertyValue("-webkit-app-region");
    if (value !== "drag" && value !== "no-drag") continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom) region = value;
  }
  return region;
}

/** Why the real window wouldn't let you click `el` (its middle is in a drag region), or null. */
export function deadInWindow(el: Element, what: string): string | null {
  const r = el.getBoundingClientRect();
  const x = Math.round(r.left + r.width / 2);
  const y = Math.round(r.top + r.height / 2);
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
  return regionAt(x, y) === "drag" ? `failed: ${what} (at ${x},${y}) is in a window drag region: the real window gives it no clicks` : null;
}
