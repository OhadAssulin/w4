import { describe, expect, it } from "vitest";
import { createLocalJWKSet, decodeJwt, decodeProtectedHeader, exportJWK, exportPKCS8, generateKeyPair, SignJWT } from "jose";
import { OidcError, verifyIdToken } from "../../src/auth/oidc.js";
import { appleClientSecretFactory, type OidcProvider } from "../../src/auth/oidc-providers.js";

async function fakeProvider() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const provider: OidcProvider = {
    id: "google",
    clientId: "client-123",
    authorizationEndpoint: "https://idp.test/auth",
    tokenEndpoint: "https://idp.test/token",
    issuer: ["https://idp.test"],
    jwks: createLocalJWKSet({ keys: [jwk] }),
    scope: "openid email",
    authParams: {},
    clientSecret: async () => "secret",
  };
  const sign = (claims: Record<string, unknown>, opts: { aud?: string; iss?: string; exp?: string } = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(opts.iss ?? "https://idp.test")
      .setAudience(opts.aud ?? "client-123")
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? "5m")
      .sign(privateKey);
  return { provider, sign };
}

describe("verifyIdToken", () => {
  it("accepts a valid token and extracts the identity", async () => {
    const { provider, sign } = await fakeProvider();
    const token = await sign({ sub: "abc", nonce: "n1", email: "Maya@Example.com", email_verified: true, name: "Maya" });
    await expect(verifyIdToken(provider, token, "n1")).resolves.toEqual({
      provider: "google",
      subject: "abc",
      email: "maya@example.com",
      emailVerified: true,
      phone: null,
      name: "Maya",
    });
  });

  it("treats Apple's string email_verified and missing emails correctly", async () => {
    const { provider, sign } = await fakeProvider();
    const a = await verifyIdToken(provider, await sign({ sub: "s", nonce: "n", email: "a@b.co", email_verified: "true" }), "n");
    expect(a.emailVerified).toBe(true);
    const b = await verifyIdToken(provider, await sign({ sub: "s", nonce: "n" }), "n");
    expect(b).toMatchObject({ email: null, emailVerified: false });
  });

  it.each([
    ["wrong nonce", { sub: "s", nonce: "other" }, {}],
    ["missing sub", { nonce: "n" }, {}],
    ["wrong audience", { sub: "s", nonce: "n" }, { aud: "someone-else" }],
    ["wrong issuer", { sub: "s", nonce: "n" }, { iss: "https://evil.test" }],
    ["expired", { sub: "s", nonce: "n" }, { exp: "-5m" }],
  ])("rejects %s", async (_label, claims, opts) => {
    const { provider, sign } = await fakeProvider();
    await expect(verifyIdToken(provider, await sign(claims, opts), "n")).rejects.toBeInstanceOf(OidcError);
  });

  it("rejects tokens signed by another key", async () => {
    const { provider } = await fakeProvider();
    const other = await fakeProvider();
    await expect(verifyIdToken(provider, await other.sign({ sub: "s", nonce: "n" }), "n")).rejects.toBeInstanceOf(OidcError);
  });
});

describe("Apple client secret", () => {
  it("is an ES256 JWT with Apple's required claims, cached between calls", async () => {
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    const pem = await exportPKCS8(privateKey);
    const secret = appleClientSecretFactory({ clientId: "com.web4.signin", teamId: "TEAM123456", keyId: "KEY1234567", privateKey: pem });
    const jwt = await secret();
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    const claims = decodeJwt(jwt);
    expect(claims).toMatchObject({ iss: "TEAM123456", sub: "com.web4.signin", aud: "https://appleid.apple.com" });
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(3600);
    expect(await secret()).toBe(jwt);
  });
});
