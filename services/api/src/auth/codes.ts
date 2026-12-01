// 6-digit sign-in codes: generation, per-target send limits, verification.
// Codes are stored as HMAC-SHA256(key, channel|target|code): a 6-digit space is
// tiny, so a plain hash would be reversible from a database dump.
import type { Db, Queryable } from "../db/connection.js";
import { hmacHex, randomDigits, safeEqual } from "../lib/crypto.js";
import { ApiError, badRequest, tooMany } from "../http/errors.js";

export type CodeChannel = "email" | "phone";

export const CODE_TTL_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
/** Minimum seconds between two codes to the same target. */
export const RESEND_INTERVAL_SECONDS = 30;
/** Codes per target per hour. */
export const MAX_CODES_PER_HOUR = 5;

export interface CodeRow {
  id: string;
  code_hash: string | null;
  attempts: number;
}

export const generateCode = () => randomDigits(6);

export const hashCode = (key: Buffer, channel: CodeChannel, target: string, code: string) =>
  hmacHex(key, `${channel}\n${target}\n${code}`);

export function codeMatches(key: Buffer, channel: CodeChannel, target: string, code: string, storedHash: string) {
  return safeEqual(hashCode(key, channel, target, code), storedHash);
}

/**
 * Records a new code for a target, enforcing the per-target limits.
 * `code` is null when an external verifier (Twilio Verify) owns the code.
 */
export async function issueCode(
  sql: Db,
  key: Buffer,
  channel: CodeChannel,
  target: string,
  code: string | null,
): Promise<string> {
  return sql.begin(async (tx) => {
    // Serialise concurrent requests for the same target.
    await tx`select pg_advisory_xact_lock(hashtextextended(${`code:${channel}:${target}`}, 0))`;
    const [usage] = await tx<{ sent: number; wait: number | null }[]>`
      select count(*)::int as sent,
             ceil(extract(epoch from (max(created_at) + make_interval(secs => ${RESEND_INTERVAL_SECONDS}) - now())))::int as wait
      from auth_codes
      where channel = ${channel} and target = ${target} and created_at > now() - interval '1 hour'`;
    if (usage && usage.wait !== null && usage.wait > 0) {
      throw tooMany(`Please wait ${usage.wait} seconds before requesting another code.`, usage.wait);
    }
    if (usage && usage.sent >= MAX_CODES_PER_HOUR) {
      throw tooMany("Too many codes requested. Please try again in an hour.", 3600);
    }
    const [row] = await tx<{ id: string }[]>`
      insert into auth_codes (channel, target, code_hash, expires_at)
      values (${channel}, ${target}, ${code === null ? null : hashCode(key, channel, target, code)},
              now() + make_interval(mins => ${CODE_TTL_MINUTES}))
      returning id::text`;
    if (!row) throw new Error("insert returned no row");
    return row.id;
  });
}

export async function deleteCode(sql: Queryable, id: string): Promise<void> {
  await sql`delete from auth_codes where id = ${id}::int8`;
}

/**
 * Spends one attempt on the newest live code for a target. Atomic, and
 * committed even if the code turns out wrong.
 */
export async function takeAttempt(sql: Queryable, channel: CodeChannel, target: string): Promise<CodeRow> {
  const rows = await sql<CodeRow[]>`
    update auth_codes set attempts = attempts + 1
    where id = (
      select id from auth_codes
      where channel = ${channel} and target = ${target} and consumed_at is null and expires_at > now()
      order by created_at desc limit 1
    ) and attempts < ${MAX_ATTEMPTS}
    returning id::text, code_hash, attempts`;
  const row = rows[0];
  if (row) return row;
  const [latest] = await sql<{ attempts: number }[]>`
    select attempts from auth_codes
    where channel = ${channel} and target = ${target} and consumed_at is null and expires_at > now()
    order by created_at desc limit 1`;
  if (latest && latest.attempts >= MAX_ATTEMPTS) {
    throw new ApiError(400, "too_many_attempts", "Too many wrong codes. Request a new one.");
  }
  throw invalidCode();
}

export const invalidCode = () => badRequest("invalid_code", "That code is wrong or has expired.");

/** Marks a code used. False if it was already used or has expired. */
export async function consumeCode(sql: Queryable, id: string): Promise<{ channel: CodeChannel; target: string } | null> {
  const rows = await sql<{ channel: CodeChannel; target: string }[]>`
    update auth_codes set consumed_at = now()
    where id = ${id}::int8 and consumed_at is null and expires_at > now()
    returning channel, target`;
  return rows[0] ?? null;
}

/** Deletes expired auth artefacts. Run periodically. */
export async function purgeExpiredAuth(sql: Queryable): Promise<void> {
  await sql`delete from exchange_codes where expires_at < now() - interval '1 day'`;
  await sql`delete from oidc_sessions where expires_at < now() - interval '1 day'`;
  await sql`delete from auth_codes where expires_at < now() - interval '1 day'`;
}
