// The fill dropdown: W4's own small page in its own native view, placed above
// the website, under the field (or above it, if there's no room below). The
// page can't see or reach it; picks come back from it over IPC, checked to be
// from this view.
import { ipcMain, WebContentsView, type BrowserWindow } from "electron";
import { join } from "node:path";
import { z } from "zod";
import { POPUP, type DropdownKey, type PopupModel } from "../../../shared/autofill";
import type { Rect } from "../../../shared/ipc";
import { rendererUrl } from "../../config";

const WIDTH_MIN = 280;
const WIDTH_MAX = 380;
/** The page's card has a 6px margin for its shadow. */
const MARGIN = 6;

function popupUrl(): string {
  const base = rendererUrl();
  return base.startsWith("app://") ? "app://web4/autofill.html" : new URL("/autofill.html", base).toString();
}

export class PopupView {
  private view: WebContentsView | null = null;
  private loaded: Promise<unknown> | null = null;
  private anchor: Rect | null = null;
  private height = 120;
  shown = false;

  constructor(
    private win: BrowserWindow,
    private onPick: (ref: string) => void,
  ) {}

  private ensure(): WebContentsView {
    if (this.view) return this.view;
    const view = new WebContentsView({
      webPreferences: {
        preload: join(import.meta.dirname, "../preload/popup.cjs"),
        sandbox: true,
        contextIsolation: true,
        offscreen: Boolean(process.env.W4_SCREENSHOT),
      },
    });
    view.setBackgroundColor("#00000000");
    view.setVisible(false);
    const wc = view.webContents;
    wc.on("will-navigate", (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    ipcMain.on(POPUP.pick, (e, ref) => {
      if (e.sender === wc) this.onPick(z.string().max(80).parse(ref));
    });
    ipcMain.on(POPUP.size, (e, h) => {
      if (e.sender !== wc) return;
      this.height = Math.min(420, Math.max(40, Math.round(z.number().finite().parse(h))));
      this.place();
    });
    this.view = view;
    this.loaded = wc.loadURL(popupUrl()).catch(() => undefined);
    return view;
  }

  /** Shows `model` under `anchor` (the field, or the address bar's key, in window px). */
  async show(model: PopupModel, anchor: Rect): Promise<void> {
    const view = this.ensure();
    await this.loaded;
    if (this.win.isDestroyed()) return;
    this.anchor = anchor;
    view.webContents.send(POPUP.model, { ...model, width: this.width(anchor) - MARGIN * 2 });
    // On top of every page: added last.
    this.win.contentView.removeChildView(view);
    this.win.contentView.addChildView(view);
    this.place();
    view.setVisible(true);
    this.shown = true;
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.view?.setVisible(false);
  }

  key(key: DropdownKey): void {
    this.view?.webContents.send(POPUP.key, key);
  }

  isFocused(): boolean {
    return Boolean(this.view?.webContents.isFocused());
  }

  /** The dropdown's page (for the screenshot harness). */
  webContents(): Electron.WebContents | null {
    return this.shown ? (this.view?.webContents ?? null) : null;
  }

  bounds(): Rect | null {
    return this.shown && this.view ? this.view.getBounds() : null;
  }

  private width(anchor: Rect): number {
    return Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(anchor.width))) + MARGIN * 2;
  }

  private place(): void {
    if (!this.view || !this.anchor) return;
    const [winW = 0, winH = 0] = this.win.getContentSize();
    const a = this.anchor;
    const width = this.width(a);
    const x = Math.max(0, Math.min(Math.round(a.x) - MARGIN, winW - width));
    const below = Math.round(a.y + a.height + 2);
    const y = below + this.height <= winH ? below : Math.max(0, Math.round(a.y) - this.height - 2);
    this.view.setBounds({ x, y, width, height: this.height });
  }
}
