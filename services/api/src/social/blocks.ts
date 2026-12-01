// Blocking. A block also ends the friendship and any pending requests.
// (Clients additionally add the person to Matrix m.ignored_user_list.)
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Profile } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { parse } from "../http/validate.js";
import { toProfile, type AccountRow } from "../profiles/repo.js";
import { closePendingBetween, unfriend } from "./friends-repo.js";
import { otherPerson } from "./friends.js";
import { UserId } from "./ids.js";

export function registerBlockRoutes(app: FastifyInstance, ctx: AppContext): void {
  const config = { auth: "user" as const };

  app.get("/blocks", { config }, async (req): Promise<Profile[]> => {
    const rows = await ctx.sql<AccountRow[]>`
      select a.* from blocks b join accounts a on a.id = b.blocked_id
      where b.blocker_id = ${userOf(req).accountId}
      order by b.created_at desc`;
    return rows.map(toProfile);
  });

  app.post("/blocks", { config }, async (req) => {
    const me = userOf(req);
    const other = await otherPerson(ctx.sql, me.accountId, parse(z.object({ userId: UserId }), req.body).userId);
    await ctx.sql.begin(async (tx) => {
      await tx`insert into blocks (blocker_id, blocked_id) values (${me.accountId}, ${other.id}) on conflict do nothing`;
      await unfriend(tx, me.accountId, other.id);
      await closePendingBetween(tx, me.accountId, other.id, "cancelled");
    });
    return { ok: true };
  });

  app.delete("/blocks/:userId", { config }, async (req) => {
    const me = userOf(req);
    const other = await otherPerson(ctx.sql, me.accountId, parse(z.object({ userId: UserId }), req.params).userId);
    await ctx.sql`delete from blocks where blocker_id = ${me.accountId} and blocked_id = ${other.id}`;
    return { ok: true };
  });
}
