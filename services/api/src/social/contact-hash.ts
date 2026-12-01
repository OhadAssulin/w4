// Peppered contact hashes for discovery (scheme documented in @w4/events contacts.ts).
import { contactHashInput, msisdnFromE164, normaliseContactEmail, type ContactMedium } from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { sha256B64url, sha256Hex } from "../lib/crypto.js";

export const contactHash = (address: string, medium: ContactMedium, pepper: string) =>
  sha256B64url(contactHashInput(address, medium, pepper));

/** Short fingerprint of a pepper, to find hashes made with an older one. */
export const pepperId = (pepper: string) => sha256Hex(`w4-pepper:${pepper}`).slice(0, 16);

export interface ContactSource {
  provider: string;
  subject: string;
  email: string | null;
  email_verified: boolean;
}

/** The discoverable contact behind an identity, if any. */
export function identityContact(identity: ContactSource): { address: string; medium: ContactMedium } | null {
  if (identity.provider === "phone") return { address: msisdnFromE164(identity.subject), medium: "msisdn" };
  if (identity.provider === "email") return { address: normaliseContactEmail(identity.subject), medium: "email" };
  if (identity.email && identity.email_verified) return { address: normaliseContactEmail(identity.email), medium: "email" };
  return null;
}

export function identityContactHash(identity: ContactSource, pepper: string): string | null {
  const contact = identityContact(identity);
  return contact ? contactHash(contact.address, contact.medium, pepper) : null;
}

/** Re-hashes identities whose hash was made with a different pepper (pepper rotation). */
export async function refreshContactHashes(sql: Queryable, pepper: string): Promise<number> {
  const id = pepperId(pepper);
  let updated = 0;
  for (;;) {
    const rows = await sql<(ContactSource & { id: string })[]>`
      select id::text, provider, subject, email, email_verified from identities
      where contact_pepper_id is distinct from ${id}
      limit 500`;
    if (rows.length === 0) return updated;
    for (const row of rows) {
      await sql`
        update identities set contact_hash = ${identityContactHash(row, pepper)}, contact_pepper_id = ${id}
        where id = ${row.id}::int8`;
    }
    updated += rows.length;
  }
}
