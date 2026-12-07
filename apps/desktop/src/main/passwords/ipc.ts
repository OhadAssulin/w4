// Settings → Passwords and import, for the W4 UI. Like main/ipc.ts, only the
// UI's own page is heard and every payload is validated. Passwords leave the
// main process only when you ask to see one (after Touch ID); copying happens
// here, so a copied password never reaches the UI.
import { clipboard, dialog, ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { displayHost, ProfileId, webOrigin } from "@w4/vault";
import { IMPORT_KINDS } from "../../shared/import";
import { PW, type PasswordsState } from "../../shared/passwords";
import { isRendererUrl } from "../config";
import { detectBrowsers, importBase } from "../import/sources";
import { runImport } from "../import/run";
import { importSinks } from "../import/sinks";
import type { TabManager } from "../oldweb/tabs";
import type { Autofill } from "./autofill/controller";
import { confirmOwner } from "./touch-id";
import { currentVault, onVaultOpen } from "./vault";
import type { VaultStore } from "./vault-store";

const Id = z.uuid();
const Site = z.string().min(1).max(2048);
const Input = z.object({ profile: ProfileId, site: Site, username: z.string().max(500), password: z.string().min(1).max(1000), note: z.string().max(10_000).optional() });
const Patch = z.object({
  username: z.string().max(500).optional(),
  password: z.string().min(1).max(1000).optional(),
  note: z.string().max(10_000).optional(),
  sites: z.array(Site).min(1).max(20).optional(),
  profile: ProfileId.optional(),
});
const Plan = z
  .array(z.object({ browser: z.string().max(40), profileDir: z.string().max(100), target: ProfileId, kinds: z.array(z.enum(IMPORT_KINDS as [string, ...string[]])).min(1) }))
  .max(50);
const RectSchema = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().min(0), height: z.number().min(0) });
const CLIPBOARD_CLEAR_MS = 60_000;

/** "github.com", "https://github.com/login" → "https://github.com" (null if it isn't a website address). */
export function siteToOrigin(site: string): string | null {
  const text = site.trim();
  return webOrigin(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
}

function stateOf(store: VaultStore | null): PasswordsState {
  if (!store) return { available: false, logins: [], never: [] };
  return {
    available: true,
    logins: store.logins().map((l) => ({ ...l, host: displayHost(l.origins[0] ?? "") })),
    never: store.never().map((n) => ({ id: n.id, profile: n.profile, origin: n.origins[0]!, host: displayHost(n.origins[0]!) })),
  };
}

/** Chrome's export columns: name, url, username, password, note. */
function csv(rows: string[][]): string {
  const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

export function registerPasswordsIpc(win: BrowserWindow, autofill: Autofill, tabs: TabManager): void {
  const trusted = (e: IpcMainEvent | IpcMainInvokeEvent) => e.sender === win.webContents && isRendererUrl(e.senderFrame?.url ?? "");
  const handle = (channel: string, fn: (arg: unknown) => unknown) =>
    ipcMain.handle(channel, (e, arg) => {
      if (!trusted(e)) throw new Error("untrusted sender");
      return fn(arg);
    });
  const on = (channel: string, fn: (arg: unknown) => unknown) =>
    ipcMain.on(channel, (e, arg) => {
      if (!trusted(e)) return;
      void Promise.resolve()
        .then(() => fn(arg))
        .catch((err: Error) => console.warn(`[passwords] rejected ${channel}:`, err.message));
    });
  const store = async () => {
    const s = await currentVault();
    if (!s) throw new Error("W4 Passwords isn't available");
    return s;
  };
  const send = (channel: string, payload?: unknown) => !win.isDestroyed() && win.webContents.send(channel, payload);

  onVaultOpen((s) =>
    s.onChange(() => {
      send(PW.changed);
      autofill.vaultChanged();
    }),
  );

  handle(PW.state, async () => stateOf(await currentVault()));
  handle(PW.add, async (arg) => {
    const input = Input.parse(arg);
    const origin = siteToOrigin(input.site);
    if (!origin) return { ok: false, error: "That doesn't look like a website address." };
    await (await store()).add({ profile: input.profile, origin, username: input.username, password: input.password, note: input.note });
    return { ok: true };
  });
  handle(PW.update, async (arg) => {
    const { id, patch } = z.object({ id: Id, patch: Patch }).parse(arg);
    const origins = patch.sites?.map(siteToOrigin);
    if (origins?.some((o) => !o)) return { ok: false, error: "One of those doesn't look like a website address." };
    const rest = { ...patch };
    delete rest.sites;
    const done = await (await store()).update(id, { ...rest, ...(origins ? { origins: [...new Set(origins as string[])] } : {}) });
    return done ? { ok: true } : { ok: false, error: "That password isn't there any more." };
  });
  handle(PW.remove, async (arg) => void (await (await store()).remove(Id.parse(arg))));
  handle(PW.removeNever, async (arg) => void (await (await store()).remove(Id.parse(arg))));
  handle(PW.reveal, async (arg) => {
    const login = await (await store()).login(Id.parse(arg));
    if (!login || !(await confirmOwner(`show your password for ${displayHost(login.origins[0] ?? "")}`))) return null;
    return { password: login.password, note: login.note ?? "" };
  });
  handle(PW.copy, async (arg) => {
    const { id, what } = z.object({ id: Id, what: z.enum(["username", "password"]) }).parse(arg);
    const login = await (await store()).login(id);
    if (!login) return false;
    if (what === "password" && !(await confirmOwner(`copy your password for ${displayHost(login.origins[0] ?? "")}`))) return false;
    const value = what === "password" ? login.password : login.username;
    clipboard.writeText(value);
    // Don't leave a password on the clipboard (unless you've copied something else since).
    if (what === "password") setTimeout(() => void Promise.resolve(clipboard.readText()).then((now) => now === value && clipboard.clear()), CLIPBOARD_CLEAR_MS);
    return true;
  });
  handle(PW.exportCsv, async () => {
    const s = await store();
    if (!(await confirmOwner("export your saved passwords"))) return { ok: false, error: "Not confirmed." };
    const where = await dialog.showSaveDialog(win, { defaultPath: "W4 Passwords.csv", filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (where.canceled || !where.filePath) return { ok: false, error: "" };
    const rows = [["name", "url", "username", "password", "note"]];
    for (const l of s.logins()) {
      const full = await s.login(l.id);
      if (full) rows.push([displayHost(full.origins[0] ?? ""), full.origins[0] ?? "", full.username, full.password, full.note ?? ""]);
    }
    writeFileSync(where.filePath, csv(rows), { mode: 0o600 });
    return { ok: true };
  });
  on(PW.answerOffer, async (arg) => {
    const { id, answer } = z.object({ id: Id, answer: z.enum(["save", "never", "dismiss"]) }).parse(arg);
    await autofill.offers.answer(await store(), id, answer);
  });
  on(PW.openKey, (arg) => {
    const { tabId, rect } = z.object({ tabId: z.number().int().positive(), rect: RectSchema }).parse(arg);
    return autofill.openKey(tabId, rect);
  });
  handle(PW.importDetect, () => detectBrowsers(importBase()));
  handle(PW.importRun, (arg) => runImport(Plan.parse(arg) as never, importSinks(tabs), (p) => send(PW.importProgress, p)));
}
