import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLocalJWKSet, decodeJwt, exportJWK, generateKeyPair, SignJWT } from "jose";
import type { OidcProvider, OidcProviderId } from "../../src/auth/oidc-providers.js";
import { signInIdentity } from "../../src/auth/accounts.js";
import { call, createHarness, resetDatabase, signUp, type Harness } from "../helpers.js";

/** A fake OIDC provider whose token endpoint returns an id_token for the nonce it was given. */
async function fakeGoogle() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const state = { nonce: "", sub: "google-sub-1", email: "oidc@example.com", lastBody: "" };
  const provider: OidcProvider = {
    id: "google",
    clientId: "client-123",
    authorizationEndpoint: "https://idp.test/auth",
    tokenEndpoint: "https://idp.test/token",
    issuer: ["https://idp.test"],
    jwks: createLocalJWKSet({ keys: [jwk] }),
    scope: "openid email profile",
    authParams: {},
    clientSecret: async () => "client-secret",
    fetch: async (_url, init) => {
      state.lastBody = String(init?.body);
      const idToken = await new SignJWT({ nonce: state.nonce, email: state.email, email_verified: true, name: "Oidc Person" })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer("https://idp.test")
        .setAudience("client-123")
        .setSubject(state.sub)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return new Response(JSON.stringify({ id_token: idToken }), { status: 200, headers: { "content-type": "application/json" } });
    },
  };
  return { provider, state };
}

let h: Harness;
let google: Awaited<ReturnType<typeof fakeGoogle>>;

beforeAll(async () => {
  google = await fakeGoogle();
  h = await createHarness({ oidc: new Map<OidcProviderId, OidcProvider>([["google", google.provider]]) });
});
afterAll(() => h.close());
beforeEach(() => resetDatabase(h.sql));

describe("providers", () => {
  it("reports what is enabled", async () => {
    const res = await call(h.app, "GET", "/auth/providers");
    expect(res.body).toEqual({ oidc: ["google"], email: true, emailDirect: false, phone: true });
  });
});

describe("homeserver URL behind the Web4 proxy", () => {
  it("hands clients the origin they came in on, only when configured", async () => {
    const proxied = await createHarness({ config: { EMAIL_SIGNIN: "direct", TRUST_PROXY: "true", HOMESERVER_SAME_ORIGIN: "true" } });
    try {
      const via = { "x-forwarded-host": "192.168.1.20:8080", "x-forwarded-proto": "http" };
      const lan = await call(proxied.app, "POST", "/auth/email/direct", { body: { email: "lan@example.com" }, headers: via });
      expect(lan.body.homeserverUrl).toBe("http://192.168.1.20:8080");
      const local = await call(proxied.app, "POST", "/auth/email/direct", { body: { email: "lan@example.com" } });
      expect(local.body.homeserverUrl).toBe("http://synapse.test");
    } finally {
      await proxied.close();
    }
    // Without HOMESERVER_SAME_ORIGIN a forwarded host is ignored.
    await call(h.app, "POST", "/auth/email/start", { body: { email: "x@example.com" } });
    const res = await call(h.app, "POST", "/auth/code/verify", {
      body: { target: "x@example.com", code: h.mailbox.code("x@example.com") },
      headers: { "x-forwarded-host": "evil.test" },
    });
    expect(res.body.homeserverUrl).toBe("http://synapse.test");
  });
});

describe("email without a code", () => {
  it("is off unless EMAIL_SIGNIN=direct", async () => {
    const res = await call(h.app, "POST", "/auth/email/direct", { body: { email: "maya@example.com" } });
    expect(res.status).toBe(404);
  });

  it("signs in with just the address when enabled", async () => {
    const direct = await createHarness({ config: { EMAIL_SIGNIN: "direct" } });
    try {
      const providers = await call(direct.app, "GET", "/auth/providers");
      expect(providers.body).toMatchObject({ email: true, emailDirect: true });
      const first = await call(direct.app, "POST", "/auth/email/direct", { body: { email: "Maya@Example.com" } });
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ homeserverUrl: "http://synapse.test", isNew: true });
      const again = await call(direct.app, "POST", "/auth/email/direct", { body: { email: "maya@example.com" } });
      expect(again.body.userId).toBe(first.body.userId);
      expect(direct.mailbox.sent).toHaveLength(0);
    } finally {
      await direct.close();
    }
  });
});

describe("email codes", () => {
  it("signs a new person in and issues a Synapse JWT", async () => {
    const user = await signUp(h, "Maya@Example.com");
    expect(user.login).toMatchObject({ homeserverUrl: "http://synapse.test", isNew: true });
    expect(user.userId).toMatch(/^@u[a-z2-7]{10}:w4\.test$/);
    const claims = decodeJwt(user.login.matrixLoginToken);
    expect(claims).toMatchObject({ iss: "w4-api", aud: "w4-synapse", sub: user.userId.slice(1).split(":")[0] });
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(120);

    const me = await call(h.app, "GET", "/me", { token: user.token });
    expect(me.body).toMatchObject({ userId: user.userId, email: "maya@example.com", onboarded: false, discoverable: true });
    // The sign-in email looks like Web4 and carries both the code and the magic link.
    const mail = h.mailbox.last("maya@example.com");
    expect(mail.html).toContain("#f7f5f2");
    expect(mail.html).toContain("http://api.test/auth/magic?code=");
  });

  it("returns the same account on the next sign-in, and isNew until onboarded", async () => {
    const first = await signUp(h, "maya@example.com");
    await h.sql`update auth_codes set created_at = now() - interval '1 minute'`; // past the resend interval
    const again = await signUp(h, "maya@example.com");
    expect(again.userId).toBe(first.userId);
    expect(again.login.isNew).toBe(true);
    await call(h.app, "POST", "/me/onboarded", { token: again.token, body: { personalAgentRoomId: "!dm:w4.test" } });
    await h.sql`update auth_codes set created_at = now() - interval '1 minute'`;
    expect((await signUp(h, "maya@example.com")).login.isNew).toBe(false);
  });

  it("burns a code after 5 wrong attempts", async () => {
    await call(h.app, "POST", "/auth/email/start", { body: { email: "a@example.com" } });
    const right = h.mailbox.code("a@example.com");
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const res = await call(h.app, "POST", "/auth/code/verify", { body: { target: "a@example.com", code: wrong } });
      expect(res.body.error?.code).toBe("invalid_code");
    }
    const res = await call(h.app, "POST", "/auth/code/verify", { body: { target: "a@example.com", code: right } });
    expect(res.body.error?.code).toBe("too_many_attempts");
  });

  it("rejects expired and reused codes", async () => {
    await call(h.app, "POST", "/auth/email/start", { body: { email: "b@example.com" } });
    const code = h.mailbox.code("b@example.com");
    expect((await call(h.app, "POST", "/auth/code/verify", { body: { target: "b@example.com", code } })).status).toBe(200);
    expect((await call(h.app, "POST", "/auth/code/verify", { body: { target: "b@example.com", code } })).status).toBe(400);

    await h.sql`update auth_codes set created_at = now() - interval '1 minute'`;
    await call(h.app, "POST", "/auth/email/start", { body: { email: "b@example.com" } });
    await h.sql`update auth_codes set expires_at = now() - interval '1 second'`;
    const expired = await call(h.app, "POST", "/auth/code/verify", { body: { target: "b@example.com", code: h.mailbox.code("b@example.com") } });
    expect(expired.body.error?.code).toBe("invalid_code");
  });

  it("limits how often codes are sent to one target", async () => {
    expect((await call(h.app, "POST", "/auth/email/start", { body: { email: "c@example.com" } })).status).toBe(200);
    const again = await call(h.app, "POST", "/auth/email/start", { body: { email: "c@example.com" } });
    expect(again.status).toBe(429);
    expect(again.res.headers["retry-after"]).toBeDefined();
    for (let i = 0; i < 4; i++) {
      await h.sql`update auth_codes set created_at = created_at - interval '1 minute'`;
      expect((await call(h.app, "POST", "/auth/email/start", { body: { email: "c@example.com" } })).status).toBe(200);
    }
    await h.sql`update auth_codes set created_at = created_at - interval '1 minute'`;
    const sixth = await call(h.app, "POST", "/auth/email/start", { body: { email: "c@example.com" } });
    expect(sixth.body.error?.message).toMatch(/hour/);
  });

  it("validates input with consistent JSON errors", async () => {
    const res = await call(h.app, "POST", "/auth/email/start", { body: { email: "nope" } });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe("invalid_request");
    const bad = await call(h.app, "POST", "/auth/code/verify", { body: { target: "x@example.com", code: "12" } });
    expect(bad.body.error?.code).toBe("invalid_request");
  });
});

describe("magic links", () => {
  it("exchange once, and die once the code is used", async () => {
    await call(h.app, "POST", "/auth/email/start", { body: { email: "m@example.com" } });
    const exchange = h.mailbox.magicCode("m@example.com");
    const page = await h.app.inject({ method: "GET", url: `/auth/magic?code=${exchange}` });
    expect(page.headers["content-type"]).toContain("text/html");
    expect(page.body).toContain(`w4://auth?code=${exchange}`);

    const first = await call(h.app, "POST", "/auth/exchange", { body: { code: exchange } });
    expect(first.status).toBe(200);
    expect(first.body.userId).toMatch(/^@u/);
    expect((await call(h.app, "POST", "/auth/exchange", { body: { code: exchange } })).status).toBe(400);

    await h.sql`update auth_codes set created_at = now() - interval '1 minute'`;
    await call(h.app, "POST", "/auth/email/start", { body: { email: "m@example.com" } });
    const link = h.mailbox.magicCode("m@example.com");
    await call(h.app, "POST", "/auth/code/verify", { body: { target: "m@example.com", code: h.mailbox.code("m@example.com") } });
    expect((await call(h.app, "POST", "/auth/exchange", { body: { code: link } })).status).toBe(400);
  });
});

describe("phone codes", () => {
  it("normalises the number and signs in", async () => {
    expect((await call(h.app, "POST", "/auth/phone/start", { body: { phone: "+1 (415) 555-0123" } })).status).toBe(200);
    const code = h.sms.latest("+14155550123")?.code as string;
    const res = await call(h.app, "POST", "/auth/code/verify", { body: { target: "+1 415 555 0123", code } });
    expect(res.status).toBe(200);
    const { accessToken } = await h.matrix.login(res.body.matrixLoginToken as string);
    expect((await call(h.app, "GET", "/me", { token: accessToken })).body.phone).toBe("+14155550123");
  });

  it("rejects numbers that aren't valid international numbers", async () => {
    const res = await call(h.app, "POST", "/auth/phone/start", { body: { phone: "4155550123" } });
    expect(res.body.error?.code).toBe("invalid_phone");
  });

  it("exposes the dev SMS hook only to local requests", async () => {
    await call(h.app, "POST", "/auth/phone/start", { body: { phone: "+447911123456" } });
    const local = await call(h.app, "GET", "/dev/sms/latest?to=%2B447911123456");
    expect(local.body.code).toMatch(/^\d{6}$/);
    const remote = await h.app.inject({ method: "GET", url: "/dev/sms/latest?to=%2B447911123456", remoteAddress: "203.0.113.9" });
    expect(remote.statusCode).toBe(403);
  });
});

describe("OIDC", () => {
  const startFlow = async () => {
    const start = await h.app.inject({ method: "GET", url: "/auth/oidc/google/start?redirect=w4://auth" });
    expect(start.statusCode).toBe(302);
    const location = new URL(start.headers.location as string);
    google.state.nonce = location.searchParams.get("nonce") as string;
    return location;
  };

  it("runs the code flow with PKCE, state and nonce, then exchanges", async () => {
    const location = await startFlow();
    expect(location.origin + location.pathname).toBe("https://idp.test/auth");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("redirect_uri")).toBe("http://api.test/auth/oidc/google/callback");
    const state = location.searchParams.get("state") as string;

    const cb = await h.app.inject({ method: "GET", url: `/auth/oidc/google/callback?code=abc&state=${state}` });
    expect(cb.statusCode).toBe(302);
    const back = new URL(cb.headers.location as string);
    expect(`${back.protocol}//${back.host}`).toBe("w4://auth");
    expect(google.state.lastBody).toContain("code_verifier=");

    const login = await call(h.app, "POST", "/auth/exchange", { body: { code: back.searchParams.get("code") } });
    expect(login.status).toBe(200);
    const { accessToken } = await h.matrix.login(login.body.matrixLoginToken as string);
    const me = await call(h.app, "GET", "/me", { token: accessToken });
    expect(me.body).toMatchObject({ email: "oidc@example.com", displayName: "Oidc Person" });

    // State is single-use.
    const replay = await h.app.inject({ method: "GET", url: `/auth/oidc/google/callback?code=abc&state=${state}` });
    expect(replay.headers.location).toBe("w4://auth?error=invalid_state");
  });

  it("accepts the form_post callback and reports provider errors", async () => {
    const location = await startFlow();
    const state = location.searchParams.get("state") as string;
    const cb = await h.app.inject({
      method: "POST",
      url: "/auth/oidc/google/callback",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: `state=${state}&error=access_denied`,
    });
    expect(cb.headers.location).toBe("w4://auth?error=access_denied");
  });

  it("rejects id_tokens with the wrong nonce", async () => {
    const location = await startFlow();
    google.state.nonce = "tampered";
    const cb = await h.app.inject({ method: "GET", url: `/auth/oidc/google/callback?code=abc&state=${location.searchParams.get("state")}` });
    expect(cb.headers.location).toBe("w4://auth?error=invalid_id_token");
  });

  it("refuses unknown redirects and disabled providers", async () => {
    expect((await h.app.inject({ method: "GET", url: "/auth/oidc/google/start?redirect=https://evil.test" })).statusCode).toBe(400);
    expect((await h.app.inject({ method: "GET", url: "/auth/oidc/apple/start" })).statusCode).toBe(404);
  });

  it("links a verified OIDC email to the existing email account", async () => {
    const user = await signUp(h, "oidc@example.com");
    const location = await startFlow();
    const cb = await h.app.inject({ method: "GET", url: `/auth/oidc/google/callback?code=abc&state=${location.searchParams.get("state")}` });
    const login = await call(h.app, "POST", "/auth/exchange", { body: { code: new URL(cb.headers.location as string).searchParams.get("code") } });
    expect(login.body.userId).toBe(user.userId);
  });

  it("does not link unverified emails", async () => {
    const user = await signUp(h, "someone@example.com");
    const { account } = await signInIdentity(
      h.sql,
      { provider: "apple", subject: "apple-1", email: "someone@example.com", emailVerified: false, phone: null, name: null },
      { serverName: "w4.test", pepper: h.ctx.config.contactPepper },
    );
    expect(account.user_id).not.toBe(user.userId);
  });
});

describe("sessions", () => {
  it("rejects missing and unknown Matrix tokens", async () => {
    expect((await call(h.app, "GET", "/me")).status).toBe(401);
    const res = await call(h.app, "GET", "/me", { token: "syt_unknown" });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe("unauthorized");
  });
});
