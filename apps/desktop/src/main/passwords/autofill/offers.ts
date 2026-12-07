// "Save password for github.com?" / "Update password?": what a sign-in that
// went through should offer, and the offers waiting for an answer. The
// password stays here (the UI gets the site and the username only); an offer
// lasts 5 minutes or until it's answered.
import { randomUUID } from "node:crypto";
import { displayHost } from "@w4/vault";
import type { OfferAnswer, SaveOffer } from "../../../shared/passwords";
import type { VaultStore } from "../vault-store";

const TTL_MS = 5 * 60_000;

export interface Signin {
  profile: string;
  origin: string;
  username: string;
  password: string;
}

interface Offer extends SaveOffer {
  origin: string;
  password: string;
  /** The login an update changes. */
  loginId?: string;
  expires: number;
}

/** What to offer after `signin`: nothing (a "never" site, or nothing changed), save, or update. */
export async function decide(store: VaultStore, s: Signin): Promise<{ kind: "save" } | { kind: "update"; loginId: string } | null> {
  if (!s.password || store.isNever(s.origin, s.profile)) return null;
  const same = store.find(s.origin, s.profile).filter((m) => m.kind === "exact" && m.login.username === s.username);
  for (const m of same) {
    const login = await store.login(m.login.id);
    if (login?.password === s.password) return null;
  }
  return same[0] ? { kind: "update", loginId: same[0].login.id } : { kind: "save" };
}

export class Offers {
  private offers = new Map<string, Offer>();

  constructor(private emit: (offers: SaveOffer[]) => void) {}

  /** Offers for `signin` (replacing the tab's earlier one). Returns its id, or null if there's nothing to offer. */
  async offer(store: VaultStore, s: Signin, tabId: number | null, generated = false): Promise<string | null> {
    const what = await decide(store, s);
    this.dropTab(tabId, false);
    if (!what) {
      this.publish();
      return null;
    }
    const id = randomUUID();
    this.offers.set(id, {
      id,
      kind: what.kind,
      host: displayHost(s.origin),
      username: s.username,
      profile: s.profile,
      tabId,
      generated,
      origin: s.origin,
      password: s.password,
      ...(what.kind === "update" ? { loginId: what.loginId } : {}),
      expires: Date.now() + TTL_MS,
    });
    this.publish();
    return id;
  }

  async answer(store: VaultStore, id: string, answer: OfferAnswer): Promise<void> {
    const o = this.offers.get(id);
    if (!o) return;
    this.offers.delete(id);
    if (answer === "save") {
      if (o.kind === "update" && o.loginId) await store.update(o.loginId, { password: o.password, username: o.username });
      else await store.add({ profile: o.profile, origin: o.origin, username: o.username, password: o.password });
    } else if (answer === "never") await store.addNever(o.origin, o.profile);
    this.publish();
  }

  /** A tab closed or went elsewhere: its offer goes. */
  dropTab(tabId: number | null, publish = true): void {
    for (const [id, o] of this.offers) if (o.tabId === tabId) this.offers.delete(id);
    if (publish) this.publish();
  }

  private publish(): void {
    const now = Date.now();
    for (const [id, o] of this.offers) if (o.expires < now) this.offers.delete(id);
    this.emit(
      [...this.offers.values()].map(({ origin: _o, password: _p, loginId: _l, expires: _e, ...offer }) => offer),
    );
  }
}
