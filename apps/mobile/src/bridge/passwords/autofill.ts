// W4 Passwords in a phone's websites (tabs and room layouts' website areas): the
// desktop's autofill controller (main/passwords/autofill/controller.ts), with
// the page script injected by the WebTabs plugin (native WebAutofill) and a fill
// bar in the W4 UI instead of a dropdown. A frame's origin comes from WebKit /
// Android, never from the page, and goes along with every fill (the script
// checks it again in the frame). Sign-ins that went through become offers.
import type { PluginListenerHandle } from "@capacitor/core";
import { bestMatch, displayHost, matchOrigin, strongPassword, webOrigin } from "@w4/vault";
import type { FieldFocus, PopupItem } from "../../../../desktop/src/shared/autofill";
import type { FillBar, KeyState, SaveOffer } from "../../../../desktop/src/shared/passwords";
import { Offers } from "../../../../desktop/src/main/passwords/autofill/offers";
import type { VaultStore } from "../../../../desktop/src/main/passwords/vault-store";
import { viewOf } from "../web-views";
import { webTabs } from "../webtabs";
import { confirmOwner } from "./owner";
import { currentVault } from "./vault";
import { HARNESS_URL } from "../harness";

interface AutofillEvent {
  id: number;
  frame: string;
  origin: string;
  main: boolean;
  kind: string;
  payload: unknown;
}
interface Update {
  id: number;
  url?: string;
  loading?: boolean;
}
interface Plugin {
  autofill(o: { id: number; frame: string; kind: string; payload: unknown }): Promise<{ sent: boolean }>;
  addListener(event: "autofill", cb: (e: AutofillEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "update", cb: (u: Update) => void): Promise<PluginListenerHandle>;
}
const WebTabs = webTabs<Plugin>();

/** A sign-in's offer waits this long for the page to show it went through. */
const PENDING_MS = 2 * 60_000;
/** A username typed on a username-first page is used by the password page for this long. */
const USERNAME_MS = 5 * 60_000;

interface Frame {
  frame: string;
  origin: string;
}
interface Page {
  id: number;
  url: string;
  /** Login forms per frame (the address bar's key, the fill bar). */
  forms: Map<string, Frame & { count: number }>;
  focus: (Frame & { info: FieldFocus }) | null;
  pending: { origin: string; username: string; password: string; at: number } | null;
  username: { origin: string; value: string; at: number } | null;
  generated: string | null;
  /** You closed its fill bar: not again until the page changes. */
  dismissed: boolean;
  /** The address bar's key asked for every login of the site, not just the form's. */
  always: boolean;
}
interface Target extends Frame {
  page: Page;
  profile: string;
  refs: Set<string>;
}

/** Harness builds: the last messages, for the js: step (window.__w4autofillLog). */
function debug(line: string): void {
  if (!HARNESS_URL) return;
  const log = ((globalThis as { __w4autofillLog?: string[] }).__w4autofillLog ??= []);
  log.push(line);
  if (log.length > 40) log.shift();
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export class PhoneAutofill {
  private pages = new Map<number, Page>();
  /** Each tab's fill bar and what it may fill. */
  private targets = new Map<number, Target>();
  private bars: FillBar[] = [];
  private keysTimer: ReturnType<typeof setTimeout> | null = null;
  readonly offers: Offers;
  private barListeners = new Set<(bars: FillBar[]) => void>();

  constructor(
    private emitKeys: (keys: KeyState[]) => void,
    emitOffers: (offers: SaveOffer[]) => void,
    private manage: () => void,
  ) {
    this.offers = new Offers(emitOffers);
    void WebTabs.addListener("autofill", (e) => void this.onMessage(e).catch((err: Error) => console.warn("[autofill]", err.message)));
    void WebTabs.addListener("update", (u) => this.onUpdate(u));
  }

  onBars(cb: (bars: FillBar[]) => void): () => void {
    this.barListeners.add(cb);
    cb(this.bars);
    return () => this.barListeners.delete(cb);
  }

  private page(id: number): Page {
    let p = this.pages.get(id);
    if (!p) {
      p = { id, url: "", forms: new Map(), focus: null, pending: null, username: null, generated: null, dismissed: false, always: false };
      this.pages.set(id, p);
    }
    return p;
  }

  private async onMessage(e: AutofillEvent): Promise<void> {
    const view = viewOf(e.id);
    const origin = webOrigin(e.origin);
    debug(`${e.kind} id=${e.id} view=${Boolean(view)} origin=${origin}`);
    if (!view || !origin || typeof e.frame !== "string") return;
    const page = this.page(e.id);
    const frame = { frame: e.frame, origin };
    switch (e.kind) {
      case "forms": {
        const count = typeof e.payload === "number" ? Math.max(0, Math.min(100, Math.floor(e.payload))) : 0;
        if (count === 0) page.forms.delete(e.frame);
        else page.forms.set(e.frame, { ...frame, count });
        return this.refresh();
      }
      case "focus": {
        const info = focusOf(e.payload);
        if (!info) return;
        page.focus = { ...frame, info };
        return this.refresh();
      }
      case "submitted":
        return this.onSubmitted(page, frame, e.payload);
      case "gone":
        return this.offerPending(page, false);
      default:
        // blur, key, moved: a phone's bar stays until the page changes (tapping it blurs the field).
        return;
    }
  }

  /** A page started loading something else, or its address changed. */
  private onUpdate(u: Update): void {
    const page = this.pages.get(u.id);
    if (!page) return;
    if (u.loading === true) {
      // A new document: its frames speak again.
      page.forms.clear();
      page.focus = null;
      page.dismissed = false;
      page.always = false;
      this.refresh();
    }
    // A sign-in that posts and navigates (pages are known from their first message, after
    // they loaded: this may be the first address heard). Nothing waiting: nothing happens.
    if (u.url && u.url !== page.url) {
      page.url = u.url;
      void this.offerPending(page, true);
    }
  }

  private async onSubmitted(page: Page, frame: Frame, payload: unknown): Promise<void> {
    const p = (payload ?? {}) as Record<string, unknown>;
    const kind = p.formKind;
    if (kind !== "signin" && kind !== "signup" && kind !== "username") return;
    const typed = str(p.username, 500);
    if (kind === "username") {
      page.username = { origin: frame.origin, value: typed, at: Date.now() };
      return;
    }
    const remembered = page.username;
    const username = typed || (remembered && Date.now() - remembered.at < USERNAME_MS && matchOrigin(remembered.origin, frame.origin) ? remembered.value : "");
    page.pending = { origin: frame.origin, username, password: str(p.password, 1000), at: Date.now() };
    if (page.pending.password && page.pending.password === page.generated) await this.offerPending(page, false);
  }

  /** The sign-in went through: offer to save (after a navigation, only if no login form for the site came back). */
  private async offerPending(page: Page, navigated: boolean): Promise<void> {
    const pending = page.pending;
    if (!pending || Date.now() - pending.at > PENDING_MS) return;
    if (navigated) await new Promise((r) => setTimeout(r, 1500));
    if (page.pending !== pending || !this.pages.has(page.id)) return;
    page.pending = null;
    if (navigated && [...page.forms.values()].some((f) => f.origin === pending.origin)) return;
    const view = viewOf(page.id);
    const store = await currentVault();
    debug(`offer? view=${Boolean(view)} vault=${Boolean(store)} user=${pending.username}`);
    if (!view || !store) return;
    await this.offers.offer(store, { profile: view.profile, ...pending }, view.tabId, pending.password === page.generated);
  }

  /** The address bar's key: every login for the site, in the fill bar. */
  async openKey(tabId: number): Promise<void> {
    const page = this.pages.get(tabId);
    if (!page) return;
    page.dismissed = false;
    page.always = true;
    this.refresh();
  }

  /** The vault changed, or a page did: the keys and the fill bar again. */
  refresh(): void {
    this.keysTimer ??= setTimeout(() => {
      this.keysTimer = null;
      void this.recompute();
    }, 150);
  }

  private async recompute(): Promise<void> {
    const store = await currentVault();
    const keys: KeyState[] = [];
    for (const page of this.pages.values()) {
      const view = viewOf(page.id);
      if (!view || view.tabId === null || !store) continue;
      const ids = new Set<string>();
      for (const f of page.forms.values()) for (const m of store.find(f.origin, view.profile)) ids.add(m.login.id);
      keys.push({ tabId: view.tabId, logins: ids.size });
    }
    this.emitKeys(keys);
    this.showBar(store);
  }

  /** Each tab's bar: a strong password for a new-password field, else your logins for its form. */
  private showBar(store: VaultStore | null): void {
    const bars: FillBar[] = [];
    this.targets.clear();
    for (const page of this.pages.values()) {
      const view = viewOf(page.id);
      if (!view || view.tabId === null || !store || page.dismissed) continue;
      const made = this.barFor(store, page, view.profile);
      if (!made) continue;
      bars.push({ tabId: view.tabId, ...made.model });
      this.targets.set(view.tabId, { page, profile: view.profile, ...made.frame, refs: new Set(made.model.items.map((i) => i.ref)) });
    }
    this.bars = bars;
    for (const cb of this.barListeners) cb(bars);
  }

  private barFor(store: VaultStore, page: Page, profile: string): { model: Omit<FillBar, "tabId">; frame: Frame } | null {
    const f = page.focus;
    if (f && f.info.role === "new-password") {
      page.generated ??= strongPassword(f.info.rules ?? {});
      return { model: { title: "Strong password", items: [{ ref: "generate", label: "Use a strong password", detail: page.generated, icon: "spark" }] }, frame: f };
    }
    const forms = [...page.forms.values()];
    const frame = (f && f.info.formKind !== "signup" ? forms.find((x) => x.frame === f.frame) : undefined) ?? forms[0];
    if (!frame) return null;
    const matches = store.find(frame.origin, profile).slice(0, 8);
    if (!matches.length && !page.always) return null;
    const items: PopupItem[] = matches.map((m) => ({
      ref: `w4:${m.login.id}`,
      label: m.login.username || "(no username)",
      detail: m.kind === "site" ? `from ${displayHost(m.origin)}` : displayHost(m.origin),
      icon: "key" as const,
    }));
    items.push({ ref: "manage", label: "Manage passwords…", icon: "gear" });
    return { model: { title: matches.length ? `Passwords for ${displayHost(frame.origin)}` : `No passwords saved for ${displayHost(frame.origin)}`, items }, frame };
  }

  /** A tab's fill bar item was tapped: fill the frame it was shown for (after Face ID for a saved password). */
  async pick(tabId: number, ref: string): Promise<void> {
    const t = this.targets.get(tabId);
    if (!t) return;
    if (ref === "dismiss") {
      t.page.dismissed = true;
      t.page.always = false;
      return this.refresh();
    }
    if (!t.refs.has(ref)) return;
    if (ref === "manage") return this.manage();
    const store = await currentVault();
    if (!store) return;
    if (ref === "generate" && t.page.generated) {
      const password = t.page.generated;
      await this.fill(t, { password });
      await this.offers.offer(store, { profile: t.profile, origin: t.origin, username: t.page.focus?.info.username ?? "", password }, tabId, true);
      return;
    }
    const login = ref.startsWith("w4:") ? await store.login(ref.slice(3)) : null;
    if (!login || login.profile !== t.profile || !bestMatch(login.origins, t.origin)) return;
    if (!(await confirmOwner(`fill your password for ${displayHost(t.origin)}`, { grace: false }))) return;
    await this.fill(t, { username: login.username, password: login.password });
    await store.markUsed(login.id);
  }

  private async fill(t: Target, req: { username?: string; password?: string }): Promise<void> {
    await WebTabs.autofill({ id: t.page.id, frame: t.frame, kind: "fill", payload: { ...req, origin: t.origin } });
  }

  /** A page's native view closed: its state goes. */
  forget(id: number): void {
    if (this.pages.delete(id)) this.refresh();
  }
}

function focusOf(raw: unknown): FieldFocus | null {
  const p = (raw ?? {}) as Record<string, unknown>;
  const role = p.role;
  const formKind = p.formKind;
  if (role !== "username" && role !== "password" && role !== "new-password") return null;
  if (formKind !== "signin" && formKind !== "signup" && formKind !== "username") return null;
  const r = (p.rules ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : undefined);
  const rules = { minLength: num(r.minLength), maxLength: num(r.maxLength), pattern: typeof r.pattern === "string" ? r.pattern.slice(0, 500) : undefined };
  return { role, formKind, rect: null, username: str(p.username, 500), ...(role === "new-password" ? { rules } : {}) };
}
