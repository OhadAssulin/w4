// One-time exchange codes handed to the desktop app via w4://auth?code=…
// (magic links and OIDC callbacks). High-entropy, stored as sha256.
import type { Queryable } from "../db/connection.js";
import { randomToken, sha256Hex } from "../lib/crypto.js";
import type { VerifiedIdentity } from "./accounts.js";

export type ExchangeKind = "magic_link" | "oidc";

export interface ExchangeRow {
  kind: ExchangeKind;
  auth_code_id: string | null;
  identity: VerifiedIdentity | null;
}

export async function createExchangeCode(
  sql: Queryable,
  input: { kind: ExchangeKind; ttlSeconds: number; authCodeId?: string; identity?: VerifiedIdentity },
): Promise<string> {
  const code = randomToken(32);
  await sql`
    insert into exchange_codes (code_hash, kind, auth_code_id, identity, expires_at)
    values (${sha256Hex(code)}, ${input.kind}, ${input.authCodeId ?? null}::int8,
            ${input.identity ? sql.json(input.identity as never) : null},
            now() + make_interval(secs => ${input.ttlSeconds}))`;
  return code;
}

/** Atomically consumes an exchange code. Null if unknown, used or expired. */
export async function redeemExchangeCode(sql: Queryable, code: string): Promise<ExchangeRow | null> {
  const rows = await sql<ExchangeRow[]>`
    update exchange_codes set consumed_at = now()
    where code_hash = ${sha256Hex(code)} and consumed_at is null and expires_at > now()
    returning kind, auth_code_id::text, identity`;
  return rows[0] ?? null;
}
