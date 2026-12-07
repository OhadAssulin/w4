// W4's full screen (a website or a conversation fills the window, W4's chrome
// steps aside). The window goes full screen for it unless it already was (you put
// it there yourself: the green button, ⌃⌘F), and leaving W4's full screen takes
// the window out of full screen only if W4 put it there. Before, leaving always
// did, so W4 dropped out of the full screen you had it in.

/** What of a BrowserWindow this needs (a fake one in tests). */
export interface FullScreenWindow {
  isVisible(): boolean;
  isFullScreen(): boolean;
  setFullScreen(on: boolean): void;
  on(event: "leave-full-screen", listener: () => void): unknown;
}

export class Immersive {
  private on = false;
  /** W4 put the window in full screen for it (it wasn't): leaving takes it out again. */
  private owns = false;

  constructor(private win: FullScreenWindow) {
    // Out of full screen some other way (the green button, ⌃⌘F): W4's full screen is over too (the UI hears it).
    win.on("leave-full-screen", () => {
      this.on = false;
      this.owns = false;
    });
  }

  get active(): boolean {
    return this.on;
  }

  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      // A hidden window (the screenshot harness) stays as it is; the UI still goes chrome-less.
      this.owns = this.win.isVisible() && !this.win.isFullScreen();
      if (this.owns) this.win.setFullScreen(true);
      return;
    }
    if (this.owns) this.win.setFullScreen(false);
    this.owns = false;
  }
}

const byWindow = new WeakMap<FullScreenWindow, Immersive>();

/** The window's W4 full screen (made on first use). */
export function immersiveOf(win: FullScreenWindow): Immersive {
  let known = byWindow.get(win);
  if (!known) {
    known = new Immersive(win);
    byWindow.set(win, known);
  }
  return known;
}
