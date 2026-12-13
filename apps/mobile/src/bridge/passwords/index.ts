// window.w4.passwords on iPhone and Android: the PasswordsBridge the desktop's
// main process provides (main/passwords/ipc.ts), with the vault in this web view
// (vault.ts), the same checks and helpers (main/passwords/vault-api.ts), Face ID
// or the fingerprint before a password is shown, copied, exported or filled
// (owner.ts), and autofill in website tabs (autofill.ts).
import { Clipboard } from "@capacitor/clipboard";
import { z } from "zod";
import { displayHost } from "@w4/vault";
import type { FillBar, KeyState, PasswordsBridge, SaveOffer } from "../../../../desktop/src/shared/passwords";
import { addLogin, CLIPBOARD_CLEAR_MS, exportRows, Id, stateOf, updateLogin } from "../../../../desktop/src/main/passwords/vault-api";
import { saveFile } from "../files";
import { onViewClosed } from "../web-views";
import { PhoneAutofill } from "./autofill";
import { confirmOwner } from "./owner";
import { currentVault, onVaultOpen } from "./vault";
import { readBrandCache } from "@/core/brand-cache";

function listeners<T>() {
  const set = new Set<(v: T) => void>();
  return {
    emit: (v: T) => set.forEach((cb) => cb(v)),
    on(cb: (v: T) => void) {
      set.add(cb);
      return () => void set.delete(cb);
    },
  };
}

export function createPasswords(): PasswordsBridge {
  const changed = listeners<void>();
  const offers = listeners<SaveOffer[]>();
  const keys = listeners<KeyState[]>();
  const manage = listeners<void>();
  const autofill = new PhoneAutofill(keys.emit, offers.emit, () => manage.emit());
  onViewClosed((id) => autofill.forget(id));
  onVaultOpen((s) =>
    s.onChange(() => {
      changed.emit();
      autofill.refresh();
    }),
  );
  const store = async () => {
    const s = await currentVault();
    if (!s) throw new Error(`${readBrandCache().name} Passwords isn't available`);
    return s;
  };
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

  return {
    state: async () => stateOf(await currentVault()),
    onChange: (cb) => changed.on(() => cb()),
    add: async (input) => addLogin(await store(), input),
    update: async (id, patch) => updateLogin(await store(), { id, patch }),
    remove: async (id) => void (await (await store()).remove(Id.parse(id))),
    removeNever: async (id) => void (await (await store()).remove(Id.parse(id))),
    async reveal(id) {
      const login = await (await store()).login(Id.parse(id));
      if (!login || !(await confirmOwner(`show your password for ${displayHost(login.origins[0] ?? "")}`))) return null;
      return { password: login.password, note: login.note ?? "" };
    },
    async copy(id, what) {
      const login = await (await store()).login(Id.parse(id));
      if (!login) return false;
      if (what === "password" && !(await confirmOwner(`copy your password for ${displayHost(login.origins[0] ?? "")}`))) return false;
      await Clipboard.write({ string: what === "password" ? login.password : login.username });
      // A password doesn't stay on the clipboard. (Reading it first would show the phone's
      // "pasted from" notice, so it's cleared without checking.)
      if (what === "password") {
        if (clearTimer) clearTimeout(clearTimer);
        clearTimer = setTimeout(() => void Clipboard.write({ string: "" }), CLIPBOARD_CLEAR_MS);
      }
      return true;
    },
    async exportCsv() {
      const s = await store();
      if (!(await confirmOwner("export your saved passwords"))) return { ok: false, error: "Not confirmed." };
      const saved = await saveFile({ name: `${readBrandCache().name} Passwords.csv`, data: new Blob([await exportRows(s)], { type: "text/csv" }) });
      return saved ? { ok: true } : { ok: false, error: "" };
    },
    onOffers: (cb) => offers.on(cb),
    answerOffer(id, answer) {
      const parsed = z.object({ id: Id, answer: z.enum(["save", "never", "dismiss"]) }).safeParse({ id, answer });
      if (parsed.success) void store().then((s) => autofill.offers.answer(s, parsed.data.id, parsed.data.answer));
    },
    onKeys: (cb) => keys.on(cb),
    openKey: (tabId) => void autofill.openKey(tabId),
    onManage: (cb) => manage.on(() => cb()),
    onFillBars: (cb: (bars: FillBar[]) => void) => autofill.onBars(cb),
    pickFill: (tabId, ref) => void autofill.pick(tabId, ref),
  };
}
