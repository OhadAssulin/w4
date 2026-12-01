// Turns a verified sign-in identity into an account (create, find or link).
import type { Db, Queryable } from "../db/connection.js";
import { randomBase32 } from "../lib/crypto.js";
import { identityContactHash, pepperId } from "../social/contact-hash.js";
import type { AccountRow } from "../profiles/repo.js";

export type IdentityProvider = "email" | "phone" | "google" | "apple";

/** An identity whose ownership has just been proven (code, OIDC id_token). */
export interface VerifiedIdentity {
  provider: IdentityProvider;
  /** Normalised email, E.164 phone, or the OIDC `sub`. */
  subject: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  /** Suggested display name (OIDC profiles), used for new accounts only. */
  name: string | null;
}

/** The personal agent every new account starts with. */
export const PERSONAL_AGENT_ID = "scout";

export const newLocalpart = () => `u${randomBase32(10)}`;

export async function signInIdentity(
  sql: Db,
  identity: VerifiedIdentity,
  opts: { serverName: string; pepper: string },
): Promise<{ account: AccountRow; created: boolean }> {
  return sql.begin(async (tx) => {
    // Serialise sign-ins that could create or link the same account.
    const lockKey = identity.email && identity.emailVerified ? `email:${identity.email}` : `id:${identity.provider}:${identity.subject}`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

    const existing = await tx<AccountRow[]>`
      select a.* from identities i join accounts a on a.id = i.account_id
      where i.provider = ${identity.provider} and i.subject = ${identity.subject}`;
    if (existing[0]) {
      await tx`
        update identities set last_used_at = now(),
          email = coalesce(${identity.email}, email),
          email_verified = email_verified or ${identity.emailVerified}
        where provider = ${identity.provider} and subject = ${identity.subject}`;
      await refreshIdentityHash(tx, identity, opts.pepper);
      return { account: existing[0], created: false };
    }

    const linked = identity.email && identity.emailVerified ? await accountByVerifiedEmail(tx, identity.email) : null;
    const account = linked ?? (await createAccount(tx, identity, opts.serverName));
    await tx`
      insert into identities (account_id, provider, subject, email, email_verified, contact_hash, contact_pepper_id)
      values (${account.id}, ${identity.provider}, ${identity.subject}, ${identity.email}, ${identity.emailVerified},
              ${identityContactHash(toSource(identity), opts.pepper)}, ${pepperId(opts.pepper)})`;
    const [updated] = await tx<AccountRow[]>`
      update accounts set
        email = coalesce(email, ${identity.emailVerified ? identity.email : null}),
        phone = coalesce(phone, ${identity.phone}),
        updated_at = now()
      where id = ${account.id} returning *`;
    return { account: updated ?? account, created: !linked };
  });
}

const toSource = (identity: VerifiedIdentity) => ({
  provider: identity.provider,
  subject: identity.subject,
  email: identity.email,
  email_verified: identity.emailVerified,
});

async function refreshIdentityHash(tx: Queryable, identity: VerifiedIdentity, pepper: string) {
  await tx`
    update identities set contact_hash = ${identityContactHash(toSource(identity), pepper)},
      contact_pepper_id = ${pepperId(pepper)}
    where provider = ${identity.provider} and subject = ${identity.subject}`;
}

async function accountByVerifiedEmail(tx: Queryable, email: string): Promise<AccountRow | null> {
  const rows = await tx<AccountRow[]>`
    select a.* from accounts a
    where a.email = ${email}
       or exists (select 1 from identities i where i.account_id = a.id and i.email = ${email} and i.email_verified)
    order by a.created_at asc limit 1`;
  return rows[0] ?? null;
}

async function createAccount(tx: Queryable, identity: VerifiedIdentity, serverName: string): Promise<AccountRow> {
  const displayName = (identity.name ?? "").trim().slice(0, 60);
  for (let attempt = 0; attempt < 5; attempt++) {
    const localpart = newLocalpart();
    const rows = await tx<AccountRow[]>`
      insert into accounts (localpart, user_id, display_name)
      values (${localpart}, ${`@${localpart}:${serverName}`}, ${displayName})
      on conflict do nothing
      returning *`;
    const account = rows[0];
    if (!account) continue;
    await tx`
      insert into agent_installs (account_id, agent_id)
      select ${account.id}, id from agents where id = ${PERSONAL_AGENT_ID} and deleted_at is null
      on conflict do nothing`;
    return account;
  }
  throw new Error("could not allocate a unique localpart");
}
