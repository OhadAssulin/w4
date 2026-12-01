// Publishing social events after a change has been committed.
import type { AppContext } from "../context.js";
import type { Queryable } from "../db/connection.js";
import { friendOf } from "./friends-repo.js";

/** Tells both people about their new friendship, each from their own side. */
export async function announceFriendship(ctx: AppContext, a: string, b: string): Promise<void> {
  const [aSees, bSees] = await Promise.all([friendOf(ctx.sql, a, b), friendOf(ctx.sql, b, a)]);
  if (aSees) ctx.bus.publish(a, { type: "friend_accepted", friend: aSees });
  if (bSees) ctx.bus.publish(b, { type: "friend_accepted", friend: bSees });
}

export async function friendIds(sql: Queryable, accountId: string): Promise<string[]> {
  const rows = await sql<{ friend_id: string }[]>`select friend_id from friendships where account_id = ${accountId}`;
  return rows.map((r) => r.friend_id);
}
