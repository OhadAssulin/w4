import { pbkdf2Sync } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { chromeTimeToMs, decryptCookieValue, decryptValue, deriveKey, msToChromeTime, WrongKeyError } from "./chrome-crypto";

const FAKE = pathToFileURL(resolve(import.meta.dirname, "../../../scripts/lib/fake-chromium-profile.mjs")).href;
const fake = await import(FAKE);

describe("Chrome's macOS encryption", () => {
  const key = deriveKey(fake.TEST_SECRET);

  it("derives the key like Chrome (PBKDF2-SHA1, saltysalt, 1003 rounds, 16 bytes)", () => {
    expect(key.equals(pbkdf2Sync(fake.TEST_SECRET, "saltysalt", 1003, 16, "sha1"))).toBe(true);
    expect(key).toHaveLength(16);
  });

  it("decrypts v10 values, passes unencrypted ones through, refuses unknown versions", () => {
    expect(decryptValue(fake.chromeEncrypt("hunter2 ✓"), key)).toBe("hunter2 ✓");
    expect(decryptValue(Buffer.from("plain old value"), key)).toBe("plain old value");
    expect(decryptValue(Buffer.from("v11garbage-garbage"), key)).toBeNull();
  });

  it("throws WrongKeyError for another browser's key", () => {
    expect(() => decryptValue(fake.chromeEncrypt("hunter2"), deriveKey("not the secret"))).toThrow(WrongKeyError);
  });

  it("checks and drops the cookie value's host hash (database version 24+)", () => {
    const enc = fake.chromeEncryptCookie(".example.com", "session=abc");
    expect(decryptCookieValue(enc, key, ".example.com", 24)).toBe("session=abc");
    expect(() => decryptCookieValue(enc, key, ".other.com", 24)).toThrow(WrongKeyError);
    expect(() => decryptCookieValue(enc, deriveKey("not the secret"), ".example.com", 24)).toThrow(WrongKeyError);
    // Before version 24 there's no hash: the plaintext is the value.
    expect(decryptCookieValue(fake.chromeEncrypt("v=1"), key, ".example.com", 23)).toBe("v=1");
  });

  it("converts Chrome's times (µs since 1601) to ms since 1970", () => {
    expect(chromeTimeToMs(0)).toBeNull();
    expect(chromeTimeToMs(0n)).toBeNull();
    expect(chromeTimeToMs(13_000_000_000_000_000n)).toBe(1_355_526_400_000);
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    expect(chromeTimeToMs(msToChromeTime(now))).toBe(now);
    expect(msToChromeTime(now)).toBe(fake.chromeTime(now));
  });
});
