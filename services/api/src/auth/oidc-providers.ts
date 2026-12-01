// Google and Apple as OpenID Connect providers.
import { createRemoteJWKSet, importPKCS8, SignJWT, type JWTVerifyGetKey } from "jose";
import type { Config } from "../config.js";

export type OidcProviderId = "google" | "apple";

export interface OidcProvider {
  id: OidcProviderId;
  clientId: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  issuer: string[];
  jwks: JWTVerifyGetKey;
  scope: string;
  /** Extra authorisation-request parameters. */
  authParams: Record<string, string>;
  clientSecret(): Promise<string>;
  /** Injected in tests; defaults to global fetch. */
  fetch?: typeof fetch;
}

export function googleProvider(cfg: NonNullable<Config["google"]>): OidcProvider {
  return {
    id: "google",
    clientId: cfg.clientId,
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    jwks: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
    scope: "openid email profile",
    authParams: { prompt: "select_account" },
    clientSecret: async () => cfg.clientSecret,
  };
}

const APPLE_ISSUER = "https://appleid.apple.com";

/** Apple's client secret is an ES256 JWT signed with the team's private key. */
export function appleClientSecretFactory(cfg: NonNullable<Config["apple"]>, now: () => number = Date.now) {
  let cached: { value: string; refreshAt: number } | null = null;
  let key: ReturnType<typeof importPKCS8> | null = null;
  return async (): Promise<string> => {
    if (cached && cached.refreshAt > now()) return cached.value;
    key ??= importPKCS8(cfg.privateKey, "ES256");
    const issuedAt = Math.floor(now() / 1000);
    const value = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: cfg.keyId })
      .setIssuer(cfg.teamId)
      .setSubject(cfg.clientId)
      .setAudience(APPLE_ISSUER)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 3600)
      .sign(await key);
    cached = { value, refreshAt: now() + 45 * 60_000 };
    return value;
  };
}

export function appleProvider(cfg: NonNullable<Config["apple"]>): OidcProvider {
  return {
    id: "apple",
    clientId: cfg.clientId,
    authorizationEndpoint: `${APPLE_ISSUER}/auth/authorize`,
    tokenEndpoint: `${APPLE_ISSUER}/auth/token`,
    issuer: [APPLE_ISSUER],
    jwks: createRemoteJWKSet(new URL(`${APPLE_ISSUER}/auth/keys`)),
    scope: "name email",
    // Apple requires form_post whenever name/email are requested.
    authParams: { response_mode: "form_post" },
    clientSecret: appleClientSecretFactory(cfg),
  };
}

export function configuredProviders(config: Config): Map<OidcProviderId, OidcProvider> {
  const providers = new Map<OidcProviderId, OidcProvider>();
  if (config.google) providers.set("google", googleProvider(config.google));
  if (config.apple) providers.set("apple", appleProvider(config.apple));
  return providers;
}
