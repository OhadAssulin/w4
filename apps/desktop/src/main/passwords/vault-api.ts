// What Settings → Passwords asks of a vault, the same on every device: input
// checks, addresses to origins, the state the UI lists, and Chrome's CSV export.
// No Electron here: the desktop's IPC (ipc.ts) and the phones' bridge
// (apps/mobile/src/bridge/passwords) both use it.
import { z } from "zod";
import { displayHost, ProfileId, webOrigin } from "@w4/vault";
import type { PasswordsState } from "../../shared/passwords";
import type { VaultStore } from "./vault-store";

export const Id = z.uuid();
const Site = z.string().min(1).max(2048);
export const Input = z.object({ profile: ProfileId, site: Site, username: z.string().max(500), password: z.string().min(1).max(1000), note: z.string().max(10_000).optional() });
export const Patch = z.object({
  username: z.string().max(500).optional(),
  password: z.string().min(1).max(1000).optional(),
  note: z.string().max(10_000).optional(),
  sites: z.array(Site).min(1).max(20).optional(),
  profile: ProfileId.optional(),
});
/** A copied password leaves the clipboard after this long. */
export const CLIPBOARD_CLEAR_MS = 60_000;

/** "github.com", "https://github.com/login" → "https://github.com" (null if it isn't a website address). */
export function siteToOrigin(site: string): string | null {
  const text = site.trim();
  return webOrigin(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
}

export function stateOf(store: VaultStore | null): PasswordsState {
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

/** Every login as Chrome's CSV. */
export async function exportRows(store: VaultStore): Promise<string> {
  const rows = [["name", "url", "username", "password", "note"]];
  for (const l of store.logins()) {
    const full = await store.login(l.id);
    if (full) rows.push([displayHost(full.origins[0] ?? ""), full.origins[0] ?? "", full.username, full.password, full.note ?? ""]);
  }
  return csv(rows);
}

/** Adds a login from Settings → Passwords. */
export async function addLogin(store: VaultStore, arg: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const input = Input.parse(arg);
  const origin = siteToOrigin(input.site);
  if (!origin) return { ok: false, error: "That doesn't look like a website address." };
  await store.add({ profile: input.profile, origin, username: input.username, password: input.password, note: input.note });
  return { ok: true };
}

/** Changes a login (its sites given as addresses). */
export async function updateLogin(store: VaultStore, arg: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const { id, patch } = z.object({ id: Id, patch: Patch }).parse(arg);
  const origins = patch.sites?.map(siteToOrigin);
  if (origins?.some((o) => !o)) return { ok: false, error: "One of those doesn't look like a website address." };
  const rest = { ...patch };
  delete rest.sites;
  const done = await store.update(id, { ...rest, ...(origins ? { origins: [...new Set(origins as string[])] } : {}) });
  return done ? { ok: true } : { ok: false, error: "That password isn't there any more." };
}
