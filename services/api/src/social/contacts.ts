// Contact discovery: clients send peppered hashes, never raw contacts.
import type { FastifyInstance } from "fastify";
import type { z } from "zod";
import { ContactLookup, type ContactMatch } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { tooMany } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { toProfile, type AccountRow } from "../profiles/repo.js";
import { pepperId } from "./contact-hash.js";

/** Contact hashes one account may look up per day (slows enumeration). */
export const DAILY_HASH_BUDGET = 5000;
const HASH = /^[A-Za-z0-9_-]{43}$/;

export function registerContactRoutes(app: FastifyInstance, ctx: AppContext): void {
  const pepper = ctx.config.contactPepper;
  const currentPepperId = pepperId(pepper);

  app.get("/contacts/pepper", { config: { auth: "user" } }, async () => ({ pepper, algorithm: "sha256" as const }));

  app.post("/contacts/lookup", { config: { auth: "user", ...limit(30, "1 hour") } }, async (req): Promise<z.infer<typeof ContactMatch>[]> => {
    const me = userOf(req);
    const hashes = [...new Set(parse(ContactLookup, req.body).hashes.filter((h) => HASH.test(h)))];
    if (hashes.length === 0) return [];

    const [usage] = await ctx.sql<{ hashes: number }[]>`
      insert into contact_lookup_usage (account_id, day, hashes) values (${me.accountId}, current_date, ${hashes.length})
      on conflict (account_id, day) do update set hashes = contact_lookup_usage.hashes + excluded.hashes
      returning hashes`;
    if (usage && usage.hashes > DAILY_HASH_BUDGET) {
      throw tooMany("You've looked up a lot of contacts today. Try again tomorrow.");
    }

    const rows = await ctx.sql<(AccountRow & { hash: string })[]>`
      select distinct on (i.contact_hash, a.id) i.contact_hash as hash, a.*
      from identities i join accounts a on a.id = i.account_id
      where i.contact_hash = any(${hashes}::text[])
        and i.contact_pepper_id = ${currentPepperId}
        and a.discoverable
        and a.id <> ${me.accountId}
        and not exists (
          select 1 from blocks b
          where (b.blocker_id = a.id and b.blocked_id = ${me.accountId})
             or (b.blocker_id = ${me.accountId} and b.blocked_id = a.id))`;
    return rows.map((row) => ({ hash: row.hash, profile: toProfile(row) }));
  });
}
