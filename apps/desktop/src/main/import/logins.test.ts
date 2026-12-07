import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { deriveKey, WrongKeyError } from "./chrome-crypto";
import { countLogins, originOfRealm, readLogins } from "./logins";

const fake = await import(pathToFileURL(resolve(import.meta.dirname, "../../../scripts/lib/fake-chromium-profile.mjs")).href);
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function profile(logins: unknown[]): string {
  const home = mkdtempSync(join(tmpdir(), "w4-logins-test-"));
  dirs.push(home);
  fake.makeFakeBrowserHome(home, [{ id: "chrome", profiles: [{ dir: "Default", name: "Personal", logins }] }]);
  return join(home, "Google/Chrome/Default");
}

const day = 86_400_000;
const now = Date.now();

describe("readLogins", () => {
  it("reads both files, skips federated and empty, lists never-save sites, keeps the newest copy", () => {
    const path = profile([
      { origin: "https://github.com", username: "ava", password: "old", modifiedMs: now - 3 * day },
      { origin: "https://github.com", username: "ava", password: "new", modifiedMs: now - day, forAccount: true },
      { origin: "https://news.example.com", username: "ava@example.com", password: "pw2", timesUsed: 7, lastUsedMs: now - day },
      { origin: "https://social.example", username: "ava", password: "x", federationUrl: "https://accounts.google.com" },
      { origin: "https://empty.example", username: "ava", password: "" },
      { origin: "https://bank.example", never: true },
      { origin: "https://bank.example", never: true, forAccount: true },
      { origin: "android://hash@com.example.app", realm: "android://hash@com.example.app/", username: "ava", password: "app" },
      { origin: "ftp://files.example", realm: "ftp://files.example/", username: "ava", password: "ftp" },
    ]);
    const read = readLogins(path, deriveKey(fake.TEST_SECRET));
    const byOrigin = Object.fromEntries(read.logins.map((l) => [l.origin, l]));
    expect(Object.keys(byOrigin).sort()).toEqual(["android://hash@com.example.app", "https://github.com", "https://news.example.com"]);
    expect(byOrigin["https://github.com"]?.password).toBe("new");
    expect(byOrigin["https://news.example.com"]).toMatchObject({ username: "ava@example.com", password: "pw2", timesUsed: 7 });
    expect(Math.abs((byOrigin["https://news.example.com"]?.lastUsedAt ?? 0) - (now - day))).toBeLessThan(2);
    expect(read.never).toEqual(["https://bank.example"]);
    // federated, empty, ftp
    expect(read.skipped).toBe(3);
  });

  it("throws WrongKeyError when the keychain secret is another one", () => {
    const path = profile([
      { origin: "https://a.example", username: "ava", password: "one" },
      { origin: "https://b.example", username: "ava", password: "two" },
    ]);
    expect(() => readLogins(path, deriveKey("wrong secret"))).toThrow(WrongKeyError);
  });

  it("counts logins without decrypting (no never-save, no federated)", () => {
    const path = profile([
      { origin: "https://a.example", username: "ava", password: "one" },
      { origin: "https://a.example", username: "ava", password: "one again", forAccount: true },
      { origin: "https://b.example", username: "ava", password: "two" },
      { origin: "https://c.example", never: true },
      { origin: "https://d.example", username: "ava", password: "x", federationUrl: "https://accounts.google.com" },
    ]);
    expect(countLogins(path)).toBe(2);
  });

  it("an absent profile has no logins", () => {
    expect(readLogins("/nonexistent/w4/profile", deriveKey("x"))).toEqual({ logins: [], never: [], skipped: 0 });
  });
});

describe("originOfRealm", () => {
  it("keeps web origins and apps, drops the rest", () => {
    expect(originOfRealm("https://github.com/")).toBe("https://github.com");
    expect(originOfRealm("http://127.0.0.1:8080/")).toBe("http://127.0.0.1:8080");
    expect(originOfRealm("android://h@com.app/")).toBe("android://h@com.app");
    expect(originOfRealm("ftp://x/")).toBeNull();
  });
});
