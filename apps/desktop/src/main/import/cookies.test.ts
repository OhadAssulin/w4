import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { deriveKey, WrongKeyError } from "./chrome-crypto";
import { countCookies, readCookies } from "./cookies";

const fake = await import(pathToFileURL(resolve(import.meta.dirname, "../../../scripts/lib/fake-chromium-profile.mjs")).href);
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function profile(cookies: unknown[]): string {
  const home = mkdtempSync(join(tmpdir(), "w4-cookies-test-"));
  dirs.push(home);
  fake.makeFakeBrowserHome(home, [{ id: "dia", profiles: [{ dir: "Profile 1", name: "Work", cookies }] }]);
  return join(home, "Dia/User Data/Profile 1");
}

const now = Date.now();
const later = now + 10 * 86_400_000;

describe("readCookies", () => {
  it("maps Chrome's cookies to cookies.set() details", () => {
    const path = profile([
      { host: ".example.com", name: "sid", value: "abc", expiresMs: later, httpOnly: true, sameSite: "lax" },
      { host: "www.example.com", name: "pref", value: "dark", path: "/app", expiresMs: later, sameSite: "strict" },
      { host: "www.example.com", name: "__Host-token", value: "t", expiresMs: later, sameSite: "no_restriction" },
      { host: "plain.example", name: "old", value: "unencrypted", plain: true, secure: false, expiresMs: later, sameSite: "unspecified" },
    ]);
    const { cookies, skipped } = readCookies(path, deriveKey(fake.TEST_SECRET), now);
    expect(skipped).toBe(0);
    const byName = Object.fromEntries(cookies.map((c) => [c.name, c]));
    expect(byName.sid).toMatchObject({ url: "https://example.com/", domain: ".example.com", value: "abc", httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(Math.abs((byName.sid?.expirationDate ?? 0) - later / 1000)).toBeLessThan(0.01);
    expect(byName.pref).toMatchObject({ url: "https://www.example.com/app", path: "/app", sameSite: "strict" });
    expect(byName.pref?.domain).toBeUndefined();
    expect(byName["__Host-token"]).toMatchObject({ sameSite: "no_restriction" });
    expect(byName["__Host-token"]?.domain).toBeUndefined();
    expect(byName.old).toMatchObject({ url: "http://plain.example/", value: "unencrypted", secure: false, sameSite: "unspecified" });
  });

  it("leaves out session and expired cookies, and skips partitioned ones", () => {
    const path = profile([
      { host: ".example.com", name: "keep", value: "1", expiresMs: later },
      { host: ".example.com", name: "session", value: "1", session: true },
      { host: ".example.com", name: "expired", value: "1", expiresMs: now - 1000 },
      { host: ".embed.example", name: "chips", value: "1", expiresMs: later, partitionKey: "https://top.example" },
    ]);
    const { cookies, skipped } = readCookies(path, deriveKey(fake.TEST_SECRET), now);
    expect(cookies.map((c) => c.name)).toEqual(["keep"]);
    expect(skipped).toBe(1);
    expect(countCookies(path, now)).toBe(1);
  });

  it("throws WrongKeyError for the wrong keychain secret", () => {
    const path = profile([{ host: ".example.com", name: "sid", value: "abc", expiresMs: later }]);
    expect(() => readCookies(path, deriveKey("wrong secret"), now)).toThrow(WrongKeyError);
  });
});
