// Remembers window size and position between launches.
import { app, screen, type BrowserWindow, type Rectangle } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = () => join(app.getPath("userData"), "window-state.json");
const DEFAULT = { width: 1440, height: 900 };

export function restoreBounds(): Partial<Rectangle> {
  try {
    if (!existsSync(FILE())) return DEFAULT;
    const saved = JSON.parse(readFileSync(FILE(), "utf8")) as Rectangle;
    const visible = screen.getAllDisplays().some((d) => intersects(d.workArea, saved));
    return visible ? saved : { width: saved.width, height: saved.height };
  } catch {
    return DEFAULT;
  }
}

export function trackBounds(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    writeFileSync(FILE(), JSON.stringify(win.getBounds()));
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(save, 400);
  };
  win.on("resize", schedule);
  win.on("move", schedule);
  win.on("close", save);
}

function intersects(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
