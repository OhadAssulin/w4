// W4 Passwords' vault for one account, in memory: each item sealed (encrypted,
// @w4/vault) as it's stored, plus an index without passwords for listing and
// matching. A password is decrypted only when it's filled, copied or shown.
// Storage is the caller's (vault-file.ts): `persist` gets the sealed items
// after every change. No Electron or Node here: it's unit-tested as is, and the
// phones' bridge (apps/mobile/src/bridge/passwords) runs it in the web view.
import {
  bestMatch,
  openItem,
  sealItem,
  summarize,
  VaultItem,
  type LoginItem,
  type LoginSummary,
  type MatchKind,
  type NeverItem,
  type VaultKey,
} from "@w4/vault";

export interface VaultData {
  /** Item id → sealed item. */
  items: Record<string, string>;
}

export interface LoginMatch {
  login: LoginSummary;
  kind: MatchKind;
  /** The item's origin that matched. */
  origin: string;
}

export interface NewLogin {
  profile: string;
  origin: string;
  username: string;
  password: string;
  note?: string;
  source?: string;
}

export interface LoginPatch {
  username?: string;
  password?: string;
  note?: string;
  origins?: string[];
  profile?: string;
}

/** A login read from another browser (see main/import/types.ts). */
export interface ForeignLogin {
  origin: string;
  username: string;
  password: string;
  createdAt: number;
  modifiedAt: number;
  lastUsedAt: number | null;
  timesUsed: number;
}

export class VaultStore {
  private sealed = new Map<string, string>();
  private index = new Map<string, LoginSummary | NeverItem>();
  private listeners = new Set<() => void>();

  private constructor(
    private key: VaultKey,
    /** The account: part of every item's additional data. */
    private scope: string,
    private persist: (data: VaultData) => void,
  ) {}

  /** Opens stored items; ones that don't decrypt (corrupt, or another account's) are left out, not deleted. */
  static async open(key: VaultKey, scope: string, data: VaultData, persist: (data: VaultData) => void): Promise<VaultStore> {
    const store = new VaultStore(key, scope, persist);
    for (const [id, sealed] of Object.entries(data.items)) {
      try {
        const item = await openItem(key, scope, id, sealed);
        store.sealed.set(id, sealed);
        store.index.set(id, item.kind === "login" ? summarize(item) : item);
      } catch {
        console.warn(`[vault] item ${id} doesn't open; leaving it out`);
      }
    }
    return store;
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Logins, newest first (in `profile`, or all). */
  logins(profile?: string): LoginSummary[] {
    return [...this.index.values()]
      .filter((i): i is LoginSummary => i.kind === "login" && (!profile || i.profile === profile))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  never(profile?: string): NeverItem[] {
    return [...this.index.values()].filter((i): i is NeverItem => i.kind === "never" && (!profile || i.profile === profile));
  }

  /** Logins in `profile` that fit a page on `pageOrigin`: exact ones first, then the most used recently. */
  find(pageOrigin: string, profile: string): LoginMatch[] {
    const out: LoginMatch[] = [];
    for (const login of this.logins(profile)) {
      const m = bestMatch(login.origins, pageOrigin);
      if (m) out.push({ login, kind: m.kind, origin: m.origin });
    }
    const rank = (m: LoginMatch) => (m.kind === "exact" ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || (b.login.lastUsedAt ?? 0) - (a.login.lastUsedAt ?? 0) || b.login.timesUsed - a.login.timesUsed);
  }

  isNever(origin: string, profile: string): boolean {
    return this.never(profile).some((n) => n.origins[0] === origin);
  }

  /** The whole login, password included. */
  async login(id: string): Promise<LoginItem | null> {
    const sealed = this.sealed.get(id);
    if (!sealed) return null;
    const item = await openItem(this.key, this.scope, id, sealed);
    return item.kind === "login" ? item : null;
  }

  async add(input: NewLogin): Promise<LoginSummary> {
    const login = await this.addItem(input);
    this.changed();
    return login;
  }

  private async addItem(input: NewLogin, times?: Partial<Pick<LoginItem, "createdAt" | "updatedAt" | "lastUsedAt" | "timesUsed">>): Promise<LoginSummary> {
    const now = Date.now();
    const item: LoginItem = {
      id: crypto.randomUUID(),
      kind: "login",
      profile: input.profile,
      origins: [input.origin],
      username: input.username,
      password: input.password,
      ...(input.note ? { note: input.note } : {}),
      ...(input.source ? { source: input.source } : {}),
      createdAt: times?.createdAt ?? now,
      updatedAt: times?.updatedAt ?? now,
      ...(times?.lastUsedAt ? { lastUsedAt: times.lastUsedAt } : {}),
      timesUsed: times?.timesUsed ?? 0,
      version: 1,
    };
    await this.put(item);
    return summarize(item);
  }

  async update(id: string, patch: LoginPatch): Promise<LoginSummary | null> {
    const item = await this.login(id);
    if (!item) return null;
    const next: LoginItem = { ...item, version: item.version + 1, updatedAt: Date.now() };
    if (patch.username !== undefined) next.username = patch.username;
    if (patch.password !== undefined) next.password = patch.password;
    if (patch.origins !== undefined) next.origins = patch.origins;
    if (patch.profile !== undefined) next.profile = patch.profile;
    if (patch.note !== undefined) {
      if (patch.note) next.note = patch.note;
      else delete next.note;
    }
    await this.put(next);
    this.changed();
    return summarize(next);
  }

  /** A login was filled: it ranks higher next time. */
  async markUsed(id: string): Promise<void> {
    const item = await this.login(id);
    if (!item) return;
    await this.put({ ...item, lastUsedAt: Date.now(), timesUsed: item.timesUsed + 1, version: item.version + 1 });
    this.changed();
  }

  async remove(id: string): Promise<boolean> {
    if (!this.sealed.delete(id)) return false;
    this.index.delete(id);
    this.changed();
    return true;
  }

  async addNever(origin: string, profile: string): Promise<void> {
    if (this.isNever(origin, profile)) return;
    await this.putNever(origin, profile);
    this.changed();
  }

  private async putNever(origin: string, profile: string): Promise<void> {
    const now = Date.now();
    await this.put({ id: crypto.randomUUID(), kind: "never", profile, origins: [origin], createdAt: now, updatedAt: now, version: 1 });
  }

  /**
   * Logins from another browser into `profile`. Again is safe: a login already
   * here (same site and username) is updated only if the other browser's
   * password is newer and different; otherwise it's skipped.
   */
  async importLogins(profile: string, logins: ForeignLogin[], never: string[], source: string) {
    const counts = { added: 0, updated: 0, skipped: 0, never: 0 };
    for (const l of logins) {
      const known = this.logins(profile).find((s) => s.origins.includes(l.origin) && s.username === l.username);
      if (!known) {
        await this.addItem(
          { profile, origin: l.origin, username: l.username, password: l.password, source },
          { createdAt: l.createdAt, updatedAt: l.modifiedAt, lastUsedAt: l.lastUsedAt ?? undefined, timesUsed: l.timesUsed },
        );
        counts.added++;
        continue;
      }
      const item = await this.login(known.id);
      if (item && l.modifiedAt > item.updatedAt && item.password !== l.password) {
        await this.put({ ...item, password: l.password, updatedAt: l.modifiedAt, version: item.version + 1 });
        counts.updated++;
      } else counts.skipped++;
    }
    for (const origin of never) {
      if (this.isNever(origin, profile)) continue;
      await this.putNever(origin, profile);
      counts.never++;
    }
    this.changed();
    return counts;
  }

  private async put(item: VaultItem): Promise<void> {
    const valid = VaultItem.parse(item);
    this.sealed.set(valid.id, await sealItem(this.key, this.scope, valid));
    this.index.set(valid.id, valid.kind === "login" ? summarize(valid) : valid);
  }

  private changed(): void {
    this.persist({ items: Object.fromEntries(this.sealed) });
    for (const cb of this.listeners) cb();
  }
}
