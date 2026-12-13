// Autofill in websites (tabs and room layouts' website areas): listens to the
// autofill preload in every frame, shows the fill dropdown under a login field
// (or under the address bar's key), fills what you pick, and turns sign-ins
// that went through into save / update offers. A frame's origin always comes
// from Electron (the sender frame), never from the page, and is checked again
// right before anything is filled.
import { ipcMain, type BrowserWindow, type IpcMainEvent, type WebContents, type WebFrameMain } from "electron";
import { z } from "zod";
import { bestMatch, displayHost, matchOrigin, strongPassword, webOrigin } from "@w4/vault";
import { AF, type FieldFocus, type PopupModel } from "../../../shared/autofill";
import { IPC, type Rect } from "../../../shared/ipc";
import { PW, type KeyState } from "../../../shared/passwords";
import { POPUPS } from "../../../shared/popups";
import type { AreaViews } from "../../oldweb/area-views";
import type { TabManager } from "../../oldweb/tabs";
import { isWebSession } from "../../oldweb/web-pages";
import { RectSchema } from "../../ipc-guard";
import { currentVault } from "../vault";
import type { VaultStore } from "../vault-store";
import { Offers } from "./offers";
import { PopupView } from "./popup-view";
import { brandName } from "../../brand";

const FocusSchema = z.object({
  role: z.enum(["username", "password", "new-password"]),
  formKind: z.enum(["signin", "signup", "username"]),
  rect: RectSchema.nullable(),
  username: z.string().max(500),
  rules: z.object({ minLength: z.number().int().optional(), maxLength: z.number().int().optional(), pattern: z.string().max(500).optional() }).optional(),
});
const SubmittedSchema = z.object({ username: z.string().max(500), password: z.string().max(1000), formKind: z.enum(["signin", "signup", "username"]) });
const KeySchema = z.enum(["ArrowDown", "ArrowUp", "Enter", "Escape"]);
/** A sign-in's offer waits this long for the page to show it went through. */
const PENDING_MS = 2 * 60_000;
/** A username typed on a username-first page is used by the password page for this long. */
const USERNAME_MS = 5 * 60_000;

interface Page {
  wc: WebContents;
  tabId: number | null;
  /** Login forms per frame (the address bar's key). */
  forms: Map<number, { frame: WebFrameMain; origin: string; count: number }>;
  focus: { frame: WebFrameMain; origin: string; info: FieldFocus } | null;
  pending: { origin: string; username: string; password: string; at: number } | null;
  username: { origin: string; value: string; at: number } | null;
  generated: string | null;
}

interface Target {
  page: Page;
  frame: WebFrameMain;
  origin: string;
  profile: string;
  refs: Set<string>;
}

export class Autofill {
  private pages = new Map<number, Page>();
  private target: Target | null = null;
  private blurTimer: NodeJS.Timeout | null = null;
  private keysTimer: NodeJS.Timeout | null = null;
  readonly popup: PopupView;
  readonly offers: Offers;

  constructor(
    private win: BrowserWindow,
    private tabs: TabManager,
    private areas: AreaViews,
  ) {
    this.popup = new PopupView(win, (ref) => void this.pick(ref));
    this.offers = new Offers((offers) => this.send(PW.offers, offers));
    this.listen();
  }

  private send(channel: string, payload?: unknown): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(channel, payload);
  }

  /** Which website `wc` is: its tab (or area, or popup), profile, and where it's drawn now. */
  private locate(wc: WebContents): { tabId: number | null; profile: string; bounds: Rect | null } | null {
    return this.tabs.locate(wc) ?? this.areas.locate(wc) ?? this.tabs.popups.locate(wc);
  }

  private listen(): void {
    const on = (channel: string, fn: (p: Page, frame: WebFrameMain, arg: unknown) => unknown) =>
      ipcMain.on(channel, (e: IpcMainEvent, arg: unknown) => {
        const page = this.pageOf(e.sender);
        if (process.env.W4_AUTOFILL_DEBUG) console.log(`[autofill] ${channel} ${JSON.stringify(arg)} from ${e.senderFrame?.origin} page=${Boolean(page)}`);
        if (!page || !e.senderFrame) return;
        try {
          void Promise.resolve(fn(page, e.senderFrame, arg)).catch((err: Error) => console.warn(`[autofill] ${channel}:`, err.message));
        } catch (err) {
          console.warn(`[autofill] rejected ${channel}:`, (err as Error).message);
        }
      });
    on(AF.forms, (p, frame, n) => this.onForms(p, frame, z.number().int().min(0).max(100).parse(n)));
    on(AF.focus, (p, frame, info) => this.onFocus(p, frame, FocusSchema.parse(info)));
    on(AF.blur, (p) => this.target?.page === p && this.hideSoon());
    on(AF.moved, (p) => this.target?.page === p && this.hide());
    on(AF.key, (p, _f, key) => {
      if (this.target?.page !== p || !this.popup.shown) return;
      const k = KeySchema.parse(key);
      if (k === "Escape") this.hide();
      else this.popup.key(k);
    });
    on(AF.submitted, (p, frame, s) => this.onSubmitted(p, frame, SubmittedSchema.parse(s)));
    on(AF.gone, (p) => this.offerPending(p, false));
    // The UI moved or covered the pages, or switched tabs: the dropdown closes.
    for (const ch of [IPC.oldWebBounds, IPC.pagesCover, IPC.oldWebActivate, IPC.oldWebNavigate, IPC.areaViewBounds, POPUPS.bounds]) ipcMain.on(ch, () => this.hide());
    this.win.on("blur", () => this.hide());
  }

  /** The page state for a website's webContents (null for anything that isn't one). */
  private pageOf(wc: WebContents): Page | null {
    const known = this.pages.get(wc.id);
    // A popup made a tab: from now on it's that tab's (the address bar's key).
    if (known && known.tabId === null) known.tabId = this.tabs.locate(wc)?.tabId ?? null;
    if (known) return known;
    if (!isWebSession(wc.session)) return null;
    const where = this.locate(wc);
    if (!where) return null;
    const page: Page = { wc, tabId: where.tabId, forms: new Map(), focus: null, pending: null, username: null, generated: null };
    this.pages.set(wc.id, page);
    wc.on("did-navigate", () => {
      page.forms.clear();
      page.focus = null;
      if (this.target?.page === page) this.hide();
      this.offerPending(page, true);
      this.updateKeys();
    });
    wc.on("did-navigate-in-page", (_e, _url, isMainFrame) => isMainFrame && this.offerPending(page, true));
    // A sign-in inside an iframe posts and navigates just that frame.
    wc.on("did-frame-navigate", (_e, _url, _code, _status, isMainFrame) => !isMainFrame && this.offerPending(page, true));
    wc.once("destroyed", () => {
      this.pages.delete(wc.id);
      if (this.target?.page === page) this.target = null;
      this.updateKeys();
    });
    return page;
  }

  private onForms(page: Page, frame: WebFrameMain, count: number): void {
    const origin = webOrigin(frame.origin);
    if (!origin || count === 0) page.forms.delete(frame.frameTreeNodeId);
    else page.forms.set(frame.frameTreeNodeId, { frame, origin, count });
    this.updateKeys();
  }

  private async onFocus(page: Page, frame: WebFrameMain, info: FieldFocus): Promise<void> {
    const origin = webOrigin(frame.origin);
    if (!origin) return;
    page.focus = { frame, origin, info };
    this.cancelBlur();
    const where = this.locate(page.wc);
    const store = await currentVault();
    if (!where?.bounds || !info.rect || !store) return this.hide();
    const model = this.fieldModel(store, page, origin, where.profile, info);
    if (!model) return this.hide();
    const z = page.wc.getZoomFactor();
    const b = where.bounds;
    const anchor = { x: b.x + info.rect.x * z, y: b.y + info.rect.y * z, width: info.rect.width * z, height: info.rect.height * z };
    if (anchor.y + anchor.height < b.y || anchor.y > b.y + b.height) return this.hide();
    await this.show(model, anchor, { page, frame, origin, profile: where.profile, refs: new Set() });
  }

  /** What the dropdown offers for a focused field: a strong password on new-password fields, else your logins for the site. */
  private fieldModel(store: VaultStore, page: Page, origin: string, profile: string, info: FieldFocus): PopupModel | null {
    if (info.role === "new-password") {
      page.generated = strongPassword(info.rules ?? {});
      return { title: "", items: [{ ref: "generate", label: "Use a strong password", detail: page.generated, icon: "spark" }], footer: [] };
    }
    if (info.formKind === "signup") return null;
    return this.loginsModel(store, origin, profile, false);
  }

  private loginsModel(store: VaultStore, origin: string, profile: string, always: boolean): PopupModel | null {
    const matches = store.find(origin, profile).slice(0, 8);
    if (!matches.length && !always) return null;
    return {
      title: matches.length ? `${brandName()} Passwords` : `No passwords saved for ${displayHost(origin)}`,
      items: matches.map((m) => ({
        ref: `w4:${m.login.id}`,
        label: m.login.username || "(no username)",
        detail: m.kind === "site" ? `from ${displayHost(m.origin)}` : displayHost(m.origin),
        icon: "key" as const,
      })),
      footer: [{ ref: "manage", label: "Manage passwords…", icon: "gear" }],
    };
  }

  private async show(model: PopupModel, anchor: Rect, target: Target): Promise<void> {
    for (const item of [...model.items, ...model.footer]) target.refs.add(item.ref);
    this.target = target;
    await this.popup.show(model, anchor);
    if (!target.frame.isDestroyed()) target.frame.send(AF.popup, true);
  }

  hide(): void {
    this.cancelBlur();
    const t = this.target;
    this.target = null;
    this.popup.hide();
    if (t && !t.frame.isDestroyed()) t.frame.send(AF.popup, false);
  }

  /** The field lost focus: close, unless it went to the dropdown itself (a click on it). */
  private hideSoon(): void {
    this.cancelBlur();
    this.blurTimer = setTimeout(() => !this.popup.isFocused() && this.hide(), 200);
  }

  private cancelBlur(): void {
    if (this.blurTimer) clearTimeout(this.blurTimer);
    this.blurTimer = null;
  }

  /** An item in the dropdown was picked: fill it into the frame it was shown for, if that frame is still on the same site. */
  private async pick(ref: string): Promise<void> {
    const t = this.target;
    this.hide();
    if (!t || !t.refs.has(ref) || t.page.wc.isDestroyed() || t.frame.isDestroyed() || webOrigin(t.frame.origin) !== t.origin) return;
    if (ref === "manage") return this.send(PW.manage);
    const store = await currentVault();
    if (!store) return;
    if (ref === "generate" && t.page.generated) {
      const password = t.page.generated;
      t.frame.send(AF.fill, { password });
      t.page.wc.focus();
      await this.offers.offer(store, { profile: t.profile, origin: t.origin, username: t.page.focus?.info.username ?? "", password }, t.page.tabId, true);
      return;
    }
    const login = ref.startsWith("w4:") ? await store.login(ref.slice(3)) : null;
    if (!login || login.profile !== t.profile || !bestMatch(login.origins, t.origin)) return;
    t.frame.send(AF.fill, { username: login.username, password: login.password });
    t.page.wc.focus();
    await store.markUsed(login.id);
  }

  private async onSubmitted(page: Page, frame: WebFrameMain, s: z.infer<typeof SubmittedSchema>): Promise<void> {
    const origin = webOrigin(frame.origin);
    if (!origin) return;
    if (s.formKind === "username") {
      page.username = { origin, value: s.username, at: Date.now() };
      return;
    }
    const remembered = page.username;
    const username =
      s.username || (remembered && Date.now() - remembered.at < USERNAME_MS && matchOrigin(remembered.origin, origin) ? remembered.value : "");
    page.pending = { origin, username, password: s.password, at: Date.now() };
    // A strong password W4 made up: its offer is already showing; now it knows the username.
    if (s.password === page.generated) await this.offerPending(page, false);
  }

  /**
   * The sign-in went through: offer to save. After a navigation, wait for the
   * new page: if it (or a frame) shows a login form again on the same site, the
   * sign-in failed (wrong password) and there's nothing to save.
   */
  private async offerPending(page: Page, navigated: boolean): Promise<void> {
    const pending = page.pending;
    if (!pending || Date.now() - pending.at > PENDING_MS) return;
    if (navigated) await new Promise((r) => setTimeout(r, 1500));
    if (page.pending !== pending || page.wc.isDestroyed()) return;
    page.pending = null;
    if (navigated && [...page.forms.values()].some((f) => f.origin === pending.origin)) return;
    const where = this.locate(page.wc);
    const store = await currentVault();
    if (!where || !store) return;
    await this.offers.offer(store, { profile: where.profile, ...pending }, page.tabId, pending.password === page.generated);
  }

  /** The address bar's key: tabs whose pages show a login form you have logins for. */
  private updateKeys(): void {
    this.keysTimer ??= setTimeout(() => {
      this.keysTimer = null;
      void this.emitKeys();
    }, 300);
  }

  private async emitKeys(): Promise<void> {
    const store = await currentVault();
    const keys: KeyState[] = [];
    for (const page of this.pages.values()) {
      const where = page.tabId === null || page.wc.isDestroyed() ? null : this.locate(page.wc);
      if (!where || where.tabId === null || !store) continue;
      const ids = new Set<string>();
      for (const f of page.forms.values()) for (const m of store.find(f.origin, where.profile)) ids.add(m.login.id);
      keys.push({ tabId: where.tabId, logins: ids.size });
    }
    this.send(PW.keys, keys);
  }

  /** The vault changed: the keys' counts may have. */
  vaultChanged(): void {
    this.updateKeys();
  }

  /** The address bar's key was clicked (`rect`: the key, in window px): that tab's logins under it. */
  async openKey(tabId: number, rect: Rect): Promise<void> {
    const page = [...this.pages.values()].find((p) => p.tabId === tabId && !p.wc.isDestroyed());
    const store = await currentVault();
    if (!page || !store) return;
    const forms = [...page.forms.values()].filter((f) => !f.frame.isDestroyed());
    const chosen =
      (page.focus && !page.focus.frame.isDestroyed() ? forms.find((f) => f.frame === page.focus!.frame) : undefined) ??
      forms.find((f) => f.frame === page.wc.mainFrame) ??
      forms[0];
    const where = this.locate(page.wc);
    if (!chosen || !where) return;
    const model = this.loginsModel(store, chosen.origin, where.profile, true);
    if (model) await this.show(model, { ...rect, width: Math.max(rect.width, 300) }, { page, frame: chosen.frame, origin: chosen.origin, profile: where.profile, refs: new Set() });
  }

  /** The dropdown showing now, as the harness sees it: its title and items. */
  async harnessState(): Promise<string> {
    const wc = this.popup.webContents();
    if (!wc) return "hidden";
    const text: string = await wc.executeJavaScript(`[...document.querySelectorAll(".title, .label")].map((e) => e.textContent).join(" | ")`, true);
    return `shown: ${text}`;
  }

  /** Picks the dropdown item whose label is `label` (the harness). */
  async harnessPick(label: string): Promise<string> {
    const wc = this.popup.webContents();
    if (!wc) return "not found: the dropdown is hidden";
    const ok: boolean = await wc.executeJavaScript(
      `(() => { const el = [...document.querySelectorAll(".item")].find((e) => e.querySelector(".label")?.textContent === ${JSON.stringify(label)}); if (!el) return false; el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); return true; })()`,
      true,
    );
    return ok ? "ok" : `not found: "${label}"`;
  }
}
