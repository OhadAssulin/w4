import { describe, expect, it } from "vitest";
import { newLocalpart } from "../../src/auth/accounts.js";
import { deriveKey, randomBase32, safeEqual, SecretBox, sha256Hex } from "../../src/lib/crypto.js";
import { AGENT_TOKEN, hashAgentToken, newAgentToken, newWebhookSecret, openWebhookSecret, sealWebhookSecret } from "../../src/registry/credentials.js";
import { newInviteToken } from "../../src/social/invites.js";

const master = "unit-test-secret-0123456789abcdefghijkl";

describe("SecretBox (AES-256-GCM)", () => {
  const box = new SecretBox(deriveKey(master, "webhook-secret/v1"));

  it("round-trips and uses a fresh IV every time", () => {
    const a = box.seal("w4wh_secret", "agent:x");
    const b = box.seal("w4wh_secret", "agent:x");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(box.open(a, "agent:x")).toBe("w4wh_secret");
  });

  it("rejects a different context, key or tampered ciphertext", () => {
    const sealed = box.seal("w4wh_secret", "agent:x");
    expect(() => box.open(sealed, "agent:y")).toThrow();
    expect(() => new SecretBox(deriveKey(master, "other/v1")).open(sealed, "agent:x")).toThrow();
    const [v, iv, body] = sealed.split(".") as [string, string, string];
    const flipped = Buffer.from(body, "base64url");
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(() => box.open(`${v}.${iv}.${flipped.toString("base64url")}`, "agent:x")).toThrow();
    expect(() => box.open("garbage", "agent:x")).toThrow();
  });

  it("binds webhook secrets to their agent", () => {
    const secret = newWebhookSecret();
    const sealed = sealWebhookSecret(box, "acme", secret);
    expect(openWebhookSecret(box, "acme", sealed)).toBe(secret);
    expect(() => openWebhookSecret(box, "evil", sealed)).toThrow();
  });
});

describe("tokens and identifiers", () => {
  it("agent tokens have the w4at_ format and are stored as sha256", () => {
    const token = newAgentToken();
    expect(token).toMatch(AGENT_TOKEN);
    expect(hashAgentToken(token)).toBe(sha256Hex(token));
    expect(hashAgentToken(token)).not.toContain(token.slice(5));
    expect(newWebhookSecret()).toMatch(/^w4wh_[A-Za-z0-9_-]{43}$/);
  });

  it("localparts are u + 10 lower-case base32 characters", () => {
    for (let i = 0; i < 200; i++) expect(newLocalpart()).toMatch(/^u[a-z2-7]{10}$/);
    expect(randomBase32(64)).toMatch(/^[a-z2-7]{64}$/);
  });

  it("invite tokens are 22 url-safe characters", () => {
    for (let i = 0; i < 50; i++) expect(newInviteToken()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("derives distinct keys per purpose", () => {
    expect(deriveKey(master, "a").equals(deriveKey(master, "b"))).toBe(false);
    expect(deriveKey(master, "a").length).toBe(32);
  });

  it("compares secrets in constant time", () => {
    expect(safeEqual("secret", "secret")).toBe(true);
    expect(safeEqual("secret", "secreT")).toBe(false);
    expect(safeEqual("secret", "secret-longer")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});
