import { describe, expect, it } from "vitest";
import { newVaultKeyBytes, openItem, openVaultKey, sealItem, type LoginItem } from "../src";

const login = (over: Partial<LoginItem> = {}): LoginItem => ({
  id: "6f1c1b7e-4b7d-4a52-9d1c-3c1f0e2a9b10",
  kind: "login",
  profile: "personal",
  origins: ["https://github.com"],
  username: "ava@example.com",
  password: "correct horse battery staple",
  createdAt: 1,
  updatedAt: 2,
  timesUsed: 0,
  version: 1,
  ...over,
});

describe("item encryption", () => {
  it("round-trips, padded to 256-byte steps", async () => {
    const key = await openVaultKey(newVaultKeyBytes());
    const sealed = await sealItem(key, "@ava:w4.local", login());
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    const ct = atob(sealed.split(".")[2]!);
    expect((ct.length - 16) % 256).toBe(0);
    expect(await openItem(key, "@ava:w4.local", login().id, sealed)).toEqual(login());
  });
  it("uses a new nonce every time", async () => {
    const key = await openVaultKey(newVaultKeyBytes());
    expect(await sealItem(key, "s", login())).not.toBe(await sealItem(key, "s", login()));
  });
  it("refuses another account, another item id, a tampered ciphertext or another key", async () => {
    const key = await openVaultKey(newVaultKeyBytes());
    const sealed = await sealItem(key, "@ava:w4.local", login());
    await expect(openItem(key, "@eve:w4.local", login().id, sealed)).rejects.toThrow();
    await expect(openItem(key, "@ava:w4.local", "11111111-1111-4111-8111-111111111111", sealed)).rejects.toThrow();
    const [v, n, ct] = sealed.split(".");
    const flipped = ct!.slice(0, 10) + (ct![10] === "A" ? "B" : "A") + ct!.slice(11);
    await expect(openItem(key, "@ava:w4.local", login().id, `${v}.${n}.${flipped}`)).rejects.toThrow();
    const other = await openVaultKey(newVaultKeyBytes());
    await expect(openItem(other, "@ava:w4.local", login().id, sealed)).rejects.toThrow();
  });
  it("only takes 32-byte keys", async () => {
    await expect(openVaultKey(new Uint8Array(16))).rejects.toThrow();
  });
});
