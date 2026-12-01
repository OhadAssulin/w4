import { describe, expect, it } from "vitest";
import { codeMatches, generateCode, hashCode } from "../../src/auth/codes.js";
import { deriveKey } from "../../src/lib/crypto.js";

const key = deriveKey("unit-test-secret-0123456789abcdefghijkl", "auth-code/v1");

describe("sign-in codes", () => {
  it("are 6 decimal digits, including leading zeros", () => {
    const codes = Array.from({ length: 2000 }, generateCode);
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(codes.some((c) => c.startsWith("0"))).toBe(true);
    expect(new Set(codes).size).toBeGreaterThan(1990);
  });

  it("hash deterministically and never contain the code", () => {
    const hash = hashCode(key, "email", "a@b.co", "123456");
    expect(hash).toBe(hashCode(key, "email", "a@b.co", "123456"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("123456");
  });

  it("are bound to channel, target and key", () => {
    const hash = hashCode(key, "email", "a@b.co", "123456");
    expect(codeMatches(key, "email", "a@b.co", "123456", hash)).toBe(true);
    expect(codeMatches(key, "email", "a@b.co", "123457", hash)).toBe(false);
    expect(codeMatches(key, "email", "c@b.co", "123456", hash)).toBe(false);
    expect(codeMatches(key, "phone", "a@b.co", "123456", hash)).toBe(false);
    const otherKey = deriveKey("another-secret-0123456789abcdefghijklmn", "auth-code/v1");
    expect(codeMatches(otherKey, "email", "a@b.co", "123456", hash)).toBe(false);
  });
});
