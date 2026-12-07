import { describe, expect, it } from "vitest";
import { newVaultKeyBytes, openVaultKey } from "@w4/vault";
import { decide } from "./autofill/offers";
import { VaultStore, type VaultData } from "./vault-store";

async function fresh(data: VaultData = { items: {} }) {
  const key = await openVaultKey(newVaultKeyBytes());
  let saved: VaultData = data;
  const store = await VaultStore.open(key, "@ava:w4.local", data, (d) => (saved = d));
  return { key, store, saved: () => saved };
}

const foreign = (over: Partial<Parameters<VaultStore["importLogins"]>[1][number]> = {}) => ({
  origin: "https://github.com",
  username: "ava",
  password: "old-pass",
  createdAt: 1_000,
  modifiedAt: 2_000,
  lastUsedAt: null,
  timesUsed: 3,
  ...over,
});

describe("VaultStore", () => {
  it("stores ciphertext only, and reopens with the same key", async () => {
    const { key, store, saved } = await fresh();
    await store.add({ profile: "personal", origin: "https://github.com", username: "ava", password: "s3cret-pass" });
    expect(JSON.stringify(saved())).not.toContain("s3cret-pass");
    expect(JSON.stringify(saved())).not.toContain("github");
    const again = await VaultStore.open(key, "@ava:w4.local", saved(), () => undefined);
    const [login] = again.logins();
    expect(login?.username).toBe("ava");
    expect((await again.login(login!.id))?.password).toBe("s3cret-pass");
  });

  it("leaves out items another account's scope can't open", async () => {
    const { key, store, saved } = await fresh();
    await store.add({ profile: "personal", origin: "https://github.com", username: "ava", password: "pw" });
    const other = await VaultStore.open(key, "@eve:w4.local", saved(), () => undefined);
    expect(other.logins()).toEqual([]);
  });

  it("finds logins for a page: exact first, same site with its host, nothing elsewhere or in another profile", async () => {
    const { store } = await fresh();
    await store.add({ profile: "personal", origin: "https://login.example.com", username: "site", password: "pw" });
    await store.add({ profile: "personal", origin: "https://www.example.com", username: "exact", password: "pw" });
    await store.add({ profile: "work", origin: "https://www.example.com", username: "work", password: "pw" });
    const found = store.find("https://www.example.com", "personal");
    expect(found.map((m) => [m.login.username, m.kind])).toEqual([
      ["exact", "exact"],
      ["site", "site"],
    ]);
    expect(store.find("https://example.org", "personal")).toEqual([]);
  });

  it("imports again safely: newer passwords update, the rest is skipped, never-sites once", async () => {
    const { store } = await fresh();
    const first = await store.importLogins("personal", [foreign()], ["https://bank.example"], "chrome:Default");
    expect(first).toEqual({ added: 1, updated: 0, skipped: 0, never: 1 });
    const again = await store.importLogins("personal", [foreign()], ["https://bank.example"], "chrome:Default");
    expect(again).toEqual({ added: 0, updated: 0, skipped: 1, never: 0 });
    const newer = await store.importLogins("personal", [foreign({ password: "new-pass", modifiedAt: Date.now() + 1000 })], [], "dia:Default");
    expect(newer.updated).toBe(1);
    const [login] = store.logins("personal");
    expect((await store.login(login!.id))?.password).toBe("new-pass");
    expect(login?.source).toBe("chrome:Default");
    expect(login?.timesUsed).toBe(3);
    expect(store.isNever("https://bank.example", "personal")).toBe(true);
  });

  it("updates bump the version; a note can be cleared", async () => {
    const { store } = await fresh();
    const added = await store.add({ profile: "personal", origin: "https://a.com", username: "u", password: "p", note: "hi" });
    const updated = await store.update(added.id, { note: "" });
    expect(updated?.version).toBe(2);
    expect(updated?.hasNote).toBe(false);
  });
});

describe("save offers", () => {
  it("save a new login, update a changed one, nothing for an unchanged one or a never-site", async () => {
    const { store } = await fresh();
    const s = { profile: "personal", origin: "https://github.com", username: "ava", password: "pw-1" };
    expect(await decide(store, s)).toEqual({ kind: "save" });
    const added = await store.add({ ...s });
    expect(await decide(store, s)).toBeNull();
    expect(await decide(store, { ...s, password: "pw-2" })).toEqual({ kind: "update", loginId: added.id });
    expect(await decide(store, { ...s, username: "someone-else" })).toEqual({ kind: "save" });
    await store.addNever("https://bank.example", "personal");
    expect(await decide(store, { ...s, origin: "https://bank.example" })).toBeNull();
  });
});
