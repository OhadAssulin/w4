// Who an invite is from, in effect: a person, or the person an agent acted for.
// Clients ask before joining an invite on their own: invites from your contacts,
// and from agents acting for them, join straight away (unless you turned that
// off). The answer comes from the outreach grant the agent needed to invite
// you at all, not from anything the agent wrote in the room.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isAgentMxid, localAgentId } from "@w4/events";
import type { AppContext } from "../context.js";
import type { Queryable } from "../db/connection.js";
import { userOf } from "../http/auth.js";
import { parse } from "../http/validate.js";
import { areFriends } from "./friends-repo.js";
import { UserId } from "./ids.js";

export interface AddedBy {
  /** The person behind the invite (the inviter, or whom the agent acted for), or null if unknown. */
  onBehalfOf: string | null;
  /** That person is one of your contacts. */
  contact: boolean;
}

const Query = z.object({ inviter: UserId });
/** A grant is enough to tell for a day; invites older than that wait to be accepted. */
const GRANT_WINDOW = "1 day";

async function accountOf(sql: Queryable, userId: string): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`select id from accounts where user_id = ${userId}`;
  return rows[0]?.id ?? null;
}

/** Whom an agent last got permission to contact `me` for (the newest grant). */
async function agentActedFor(sql: Queryable, agentId: string, me: string): Promise<{ accountId: string; userId: string } | null> {
  const rows = await sql<{ account_id: string; user_id: string }[]>`
    select g.account_id, a.user_id from agent_outreach_grants g join accounts a on a.id = g.account_id
    where g.agent_id = ${agentId} and g.target = ${me} and g.created_at > now() - ${GRANT_WINDOW}::interval
    order by g.created_at desc limit 1`;
  const row = rows[0];
  return row ? { accountId: row.account_id, userId: row.user_id } : null;
}

export async function addedBy(sql: Queryable, me: { accountId: string; userId: string }, inviter: string, serverName: string): Promise<AddedBy> {
  if (isAgentMxid(inviter)) {
    const agentId = localAgentId(inviter, serverName);
    const owner = agentId ? await agentActedFor(sql, agentId, me.userId) : null;
    if (!owner) return { onBehalfOf: null, contact: false };
    return { onBehalfOf: owner.userId, contact: owner.accountId !== me.accountId && (await areFriends(sql, me.accountId, owner.accountId)) };
  }
  const account = await accountOf(sql, inviter);
  return { onBehalfOf: inviter, contact: Boolean(account && account !== me.accountId && (await areFriends(sql, me.accountId, account))) };
}

export function registerAddedByRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/me/invites/added-by", { config: { auth: "user" } }, async (req): Promise<AddedBy> => {
    const me = userOf(req);
    return addedBy(ctx.sql, me, parse(Query, req.query).inviter, ctx.config.serverName);
  });
}
