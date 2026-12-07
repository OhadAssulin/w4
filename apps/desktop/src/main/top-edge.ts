// The cursor at the top of a website whose title bar is hidden: the bar comes
// down. A native page is drawn above the UI and takes the mouse, so the UI can't
// see the cursor there (it used to keep a thin strip of its own above the page for
// that, which showed as a white bar). Instead, while the UI asks (a website's title
// bar is hidden), the main process looks where the cursor is, a few times a second,
// and says when it reaches the top edge. Only while W4 is the focused window: one
// over it would otherwise bring the bar down unseen.
import { screen, type BrowserWindow } from "electron";
import { IPC } from "../shared/ipc";

/** Where to watch, in the UI's coordinates: the top edge (y) of a column (x, width). */
export interface TopZone {
  x: number;
  y: number;
  width: number;
}

interface Point {
  x: number;
  y: number;
}

/** How close to the top counts (as the UI's EDGE_PX), and how often to look. */
export const EDGE_PX = 8;
const EVERY_MS = 60;

/** Is the cursor (on the screen) at the zone's top edge? `content`: the window's content on the screen. */
export function atTopEdge(cursor: Point, content: Point, zone: TopZone): boolean {
  const x = cursor.x - content.x;
  const y = cursor.y - content.y;
  // A pixel or two above it too: the cursor pushed against the top of the screen in full screen.
  return x >= zone.x && x <= zone.x + zone.width && y >= zone.y - 2 && y <= zone.y + EDGE_PX;
}

/** What of a BrowserWindow this needs (a fake one in tests). */
export type EdgeWindow = Pick<BrowserWindow, "isDestroyed" | "isVisible" | "isFocused" | "getContentBounds"> & { webContents: Pick<BrowserWindow["webContents"], "send"> };

export class TopEdgeWatch {
  private zone: TopZone | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inside = false;
  /** The screenshot harness puts the cursor somewhere (it can't move the real one). */
  private simulated: Point | null = null;

  constructor(
    private win: EdgeWindow,
    private cursor: () => Point = () => screen.getCursorScreenPoint(),
  ) {}

  /** Watch this zone (null: stop). */
  watch(zone: TopZone | null): void {
    this.zone = zone;
    this.inside = false;
    if (zone && !this.timer) this.timer = setInterval(() => this.tick(), EVERY_MS);
    if (!zone && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Looks once: tells the UI when the cursor has just come to the edge (once, until it leaves it). */
  tick(): void {
    if (!this.zone || this.win.isDestroyed()) return;
    // The harness's cursor counts in its hidden, unfocused window; the real one only in W4 shown and focused.
    const live = this.simulated !== null || (this.win.isVisible() && this.win.isFocused());
    const now = live && atTopEdge(this.simulated ?? this.cursor(), this.win.getContentBounds(), this.zone);
    if (now && !this.inside) this.win.webContents.send(IPC.pagesTopEdge);
    this.inside = now;
  }

  /** The harness: the cursor at this point in the UI (null: the real cursor again). */
  simulate(point: Point | null): void {
    const content = this.win.getContentBounds();
    this.simulated = point && { x: content.x + point.x, y: content.y + point.y };
    this.tick();
  }
}

const byWindow = new WeakMap<EdgeWindow, TopEdgeWatch>();

/** The window's watch (made on first use). */
export function topEdgeOf(win: EdgeWindow): TopEdgeWatch {
  let known = byWindow.get(win);
  if (!known) {
    known = new TopEdgeWatch(win);
    byWindow.set(win, known);
  }
  return known;
}
