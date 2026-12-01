import { describe, expect, it } from "vitest";
import { contactHashInput, msisdnFromE164 } from "@w4/events";
import { contactHash, identityContact, identityContactHash, pepperId } from "../../src/social/contact-hash.js";

describe("contact hashing", () => {
  it("matches the Matrix identity-service v2 example", () => {
    // https://spec.matrix.org/v1.11/identity-service-api/#post_matrixidentityv2lookup
    expect(contactHash("alice@example.com", "email", "matrixrocks")).toBe("4kenr7N9drpCJ4AfalmlGQVsOn3o2RHjkADUpXJWZUc");
  });

  it("matches what a client computes with WebCrypto", async () => {
    const input = contactHashInput(msisdnFromE164("+14155550123"), "msisdn", "pepper-123");
    expect(input).toBe("14155550123 msisdn pepper-123");
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
    expect(Buffer.from(digest).toString("base64url")).toBe(contactHash("14155550123", "msisdn", "pepper-123"));
  });

  it("derives the discoverable contact of each identity", () => {
    const base = { email: null, email_verified: false };
    expect(identityContact({ ...base, provider: "email", subject: "Maya@Example.com" })).toEqual({ address: "maya@example.com", medium: "email" });
    expect(identityContact({ ...base, provider: "phone", subject: "+14155550123" })).toEqual({ address: "14155550123", medium: "msisdn" });
    expect(identityContact({ provider: "google", subject: "1234", email: "maya@example.com", email_verified: true })).toEqual({
      address: "maya@example.com",
      medium: "email",
    });
    // Unverified OIDC emails are never discoverable.
    expect(identityContact({ provider: "apple", subject: "1234", email: "maya@example.com", email_verified: false })).toBeNull();
    expect(identityContactHash({ provider: "apple", subject: "x", email: null, email_verified: false }, "p")).toBeNull();
  });

  it("fingerprints peppers without revealing them", () => {
    expect(pepperId("a")).not.toBe(pepperId("b"));
    expect(pepperId("pepper")).toMatch(/^[0-9a-f]{16}$/);
    expect(pepperId("pepper")).not.toContain("pepper");
  });
});
