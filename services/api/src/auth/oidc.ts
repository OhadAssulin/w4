// Authorization-code flow with PKCE (S256), state and nonce.
import { jwtVerify } from "jose";
import type { Queryable } from "../db/connection.js";
import { randomToken, sha256B64url, sha256Hex } from "../lib/crypto.js";
import type { VerifiedIdentity } from "./accounts.js";
import { normaliseEmail } from "./email.js";
import type { OidcProvider } from "./oidc-providers.js";

export const OIDC_SESSION_TTL_SECONDS = 600;

export class OidcError extends Error {
  constructor(
    readonly reason: "invalid_state" | "access_denied" | "token_exchange_failed" | "invalid_id_token",
    readonly redirect: string | null,
  ) {
    super(reason);
  }
}

export const callbackUrl = (apiUrl: string, provider: OidcProvider) => `${apiUrl}/auth/oidc/${provider.id}/callback`;

/** Stores a fresh state/nonce/verifier and returns the provider's authorisation URL. */
export async function beginOidc(sql: Queryable, provider: OidcProvider, apiUrl: string, redirect: string): Promise<string> {
  const state = randomToken(32);
  const nonce = randomToken(32);
  const verifier = randomToken(48);
  await sql`
    insert into oidc_sessions (state_hash, provider, code_verifier, nonce, redirect, expires_at)
    values (${sha256Hex(state)}, ${provider.id}, ${verifier}, ${nonce}, ${redirect},
            now() + make_interval(secs => ${OIDC_SESSION_TTL_SECONDS}))`;
  const url = new URL(provider.authorizationEndpoint);
  const params: Record<string, string> = {
    response_type: "code",
    client_id: provider.clientId,
    redirect_uri: callbackUrl(apiUrl, provider),
    scope: provider.scope,
    state,
    nonce,
    code_challenge: sha256B64url(verifier),
    code_challenge_method: "S256",
    ...provider.authParams,
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

export interface CallbackParams {
  code?: string;
  state?: string;
  error?: string;
  /** Apple's first-login form field: {"name":{"firstName","lastName"}} */
  user?: string;
}

/** Validates the callback and returns the verified identity and where to send the person. */
export async function completeOidc(
  sql: Queryable,
  provider: OidcProvider,
  apiUrl: string,
  params: CallbackParams,
): Promise<{ redirect: string; identity: VerifiedIdentity }> {
  if (!params.state) throw new OidcError("invalid_state", null);
  const rows = await sql<{ code_verifier: string; nonce: string; redirect: string }[]>`
    delete from oidc_sessions
    where state_hash = ${sha256Hex(params.state)} and provider = ${provider.id} and expires_at > now()
    returning code_verifier, nonce, redirect`;
  const session = rows[0];
  if (!session) throw new OidcError("invalid_state", null);
  if (params.error || !params.code) throw new OidcError("access_denied", session.redirect);

  const idToken = await exchangeCode(provider, apiUrl, params.code, session.code_verifier, session.redirect);
  const identity = await verifyIdToken(provider, idToken, session.nonce, session.redirect);
  identity.name ??= appleUserName(params.user);
  return { redirect: session.redirect, identity };
}

async function exchangeCode(provider: OidcProvider, apiUrl: string, code: string, verifier: string, redirect: string) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: callbackUrl(apiUrl, provider),
    client_id: provider.clientId,
    client_secret: await provider.clientSecret(),
    code_verifier: verifier,
  });
  const res = await (provider.fetch ?? fetch)(provider.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) throw new OidcError("token_exchange_failed", redirect);
  const json = (await res.json().catch(() => ({}))) as { id_token?: unknown };
  if (typeof json.id_token !== "string") throw new OidcError("token_exchange_failed", redirect);
  return json.id_token;
}

export async function verifyIdToken(
  provider: OidcProvider,
  idToken: string,
  nonce: string,
  redirect: string | null = null,
): Promise<VerifiedIdentity> {
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, provider.jwks, {
      issuer: provider.issuer,
      audience: provider.clientId,
      algorithms: ["RS256", "ES256"],
      clockTolerance: 30,
    }));
  } catch {
    throw new OidcError("invalid_id_token", redirect);
  }
  if (payload.nonce !== nonce || typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new OidcError("invalid_id_token", redirect);
  }
  const email = typeof payload.email === "string" ? normaliseEmail(payload.email) : null;
  const verified = payload.email_verified === true || payload.email_verified === "true";
  return {
    provider: provider.id,
    subject: payload.sub,
    email,
    emailVerified: Boolean(email) && verified,
    phone: null,
    name: typeof payload.name === "string" ? payload.name : null,
  };
}

function appleUserName(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const user = JSON.parse(raw) as { name?: { firstName?: unknown; lastName?: unknown } };
    const parts = [user.name?.firstName, user.name?.lastName].filter((p): p is string => typeof p === "string" && p.trim() !== "");
    return parts.length ? parts.join(" ") : null;
  } catch {
    return null;
  }
}
