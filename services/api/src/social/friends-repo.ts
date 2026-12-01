// Friendship and friend-request queries.
import type { Friend, FriendRequest } from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { toProfile, type AccountRow } from "../profiles/repo.js";

export interface RequestRow {
  id: string;
  from_account: string;
  to_account: string;
  message: string;
  status: FriendRequest["status"];
  created_at: Date;
}

export async function areFriends(sql: Queryable, a: string, b: string): Promise<boolean> {
  const rows = await sql`select 1 from friendships where account_id = ${a} and friend_id = ${b}`;
  return rows.length > 0;
}

/** Creates the friendship in both directions (idempotent). */
export async function befriend(sql: Queryable, a: string, b: string): Promise<void> {
  await sql`
    insert into friendships (account_id, friend_id) values (${a}, ${b}), (${b}, ${a})
    on conflict do nothing`;
}

export async function unfriend(sql: Queryable, a: string, b: string): Promise<boolean> {
  const rows = await sql`
    delete from friendships
    where (account_id = ${a} and friend_id = ${b}) or (account_id = ${b} and friend_id = ${a})
    returning 1`;
  return rows.length > 0;
}

/** Closes every pending request between two people with the given status. */
export async function closePendingBetween(sql: Queryable, a: string, b: string, status: "accepted" | "cancelled") {
  await sql`
    update friend_requests set status = ${status}, updated_at = now()
    where status = 'pending'
      and ((from_account = ${a} and to_account = ${b}) or (from_account = ${b} and to_account = ${a}))`;
}

export async function setDmRoom(sql: Queryable, a: string, b: string, roomId: string): Promise<boolean> {
  const rows = await sql`
    update friendships set dm_room_id = ${roomId}
    where (account_id = ${a} and friend_id = ${b}) or (account_id = ${b} and friend_id = ${a})
    returning 1`;
  return rows.length > 0;
}

type FriendJoin = AccountRow & { dm_room_id: string | null; since: Date };

const toFriend = (row: FriendJoin): Friend => ({
  profile: toProfile(row),
  dmRoomId: row.dm_room_id,
  since: row.since.toISOString(),
});

export async function listFriends(sql: Queryable, accountId: string): Promise<Friend[]> {
  const rows = await sql<FriendJoin[]>`
    select a.*, f.dm_room_id, f.created_at as since
    from friendships f join accounts a on a.id = f.friend_id
    where f.account_id = ${accountId}
    order by lower(a.display_name), a.id`;
  return rows.map(toFriend);
}

/** `friendId` as seen by `accountId`. */
export async function friendOf(sql: Queryable, accountId: string, friendId: string): Promise<Friend | null> {
  const rows = await sql<FriendJoin[]>`
    select a.*, f.dm_room_id, f.created_at as since
    from friendships f join accounts a on a.id = f.friend_id
    where f.account_id = ${accountId} and f.friend_id = ${friendId}`;
  return rows[0] ? toFriend(rows[0]) : null;
}

export async function requestById(sql: Queryable, id: string): Promise<RequestRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = await sql<RequestRow[]>`select * from friend_requests where id = ${id}`;
  return rows[0] ?? null;
}

export async function pendingRequest(sql: Queryable, from: string, to: string): Promise<RequestRow | null> {
  const rows = await sql<RequestRow[]>`
    select * from friend_requests where from_account = ${from} and to_account = ${to} and status = 'pending'`;
  return rows[0] ?? null;
}

/** Expands request rows into FriendRequest objects with both profiles. */
export async function hydrateRequests(sql: Queryable, rows: RequestRow[]): Promise<FriendRequest[]> {
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.flatMap((r) => [r.from_account, r.to_account]))];
  const accounts = await sql<AccountRow[]>`select * from accounts where id = any(${ids}::uuid[])`;
  const byId = new Map(accounts.map((a) => [a.id, toProfile(a)]));
  return rows.flatMap((r) => {
    const from = byId.get(r.from_account);
    const to = byId.get(r.to_account);
    if (!from || !to) return [];
    return [{ id: r.id, from, to, message: r.message, status: r.status, createdAt: r.created_at.toISOString() }];
  });
}

export async function listRequests(sql: Queryable, accountId: string) {
  const rows = await sql<RequestRow[]>`
    select * from friend_requests
    where status = 'pending' and (from_account = ${accountId} or to_account = ${accountId})
    order by created_at desc
    limit 500`;
  const all = await hydrateRequests(sql, rows);
  const incomingIds = new Set(rows.filter((r) => r.to_account === accountId).map((r) => r.id));
  return {
    incoming: all.filter((r) => incomingIds.has(r.id)),
    outgoing: all.filter((r) => !incomingIds.has(r.id)),
  };
}
