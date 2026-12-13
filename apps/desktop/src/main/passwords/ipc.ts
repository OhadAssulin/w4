// Settings → Passwords and import, for the W4 UI. Like main/ipc.ts, only the
// UI's own page is heard and every payload is validated. Passwords leave the
// main process only when you ask to see one (after Touch ID); copying happens
// here, so a copied password never reaches the UI.
import { clipboard, dialog, ipcMain, type BrowserWindow } from "electron";
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { displayHost, ProfileId } from "@w4/vault";
import { IMPORT_KINDS } from "../../shared/import";
import { PW } from "../../shared/passwords";
import { detectBrowsers, importBase } from "../import/sources";
import { runImport } from "../import/run";
import { importSinks } from "../import/sinks";
import { isTrustedSender, RectSchema, trustedHandle } from "../ipc-guard";
import type { TabManager } from "../oldweb/tabs";
import type { Autofill } from "./autofill/controller";
import { confirmOwner } from "./touch-id";
import { currentVault, onVaultOpen } from "./vault";
import { addLogin, CLIPBOARD_CLEAR_MS, exportRows, Id, stateOf, updateLogin } from "./vault-api";
import { brandName } from "../brand";

const Plan = z
  .array(z.object({ browser: z.string().max(40), profileDir: z.string().max(100), target: ProfileId, kinds: z.array(z.enum(IMPORT_KINDS as [string, ...string[]])).min(1) }))
  .max(50);

export function registerPasswordsIpc(win: BrowserWindow, autofill: Autofill, tabs: TabManager): void {
  const trusted = trustedHandle(win);
  const handle = (channel: string, fn: (arg: unknown) => unknown) => trusted(channel, (_e, arg) => fn(arg));
  const on = (channel: string, fn: (arg: unknown) => unknown) =>
    ipcMain.on(channel, (e, arg) => {
      if (!isTrustedSender(win, e)) return;
      void Promise.resolve()
        .then(() => fn(arg))
        .catch((err: Error) => console.warn(`[passwords] rejected ${channel}:`, err.message));
    });
  const store = async () => {
    const s = await currentVault();
    if (!s) throw new Error(`${brandName()} Passwords isn't available`);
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
  handle(PW.add, async (arg) => addLogin(await store(), arg));
  handle(PW.update, async (arg) => updateLogin(await store(), arg));
  // A saved login and a "never save" site are both items: one remove for either.
  const remove = async (arg: unknown) => void (await (await store()).remove(Id.parse(arg)));
  handle(PW.remove, remove);
  handle(PW.removeNever, remove);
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
    const where = await dialog.showSaveDialog(win, { defaultPath: `${brandName()} Passwords.csv`, filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (where.canceled || !where.filePath) return { ok: false, error: "" };
    writeFileSync(where.filePath, await exportRows(s), { mode: 0o600 });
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
