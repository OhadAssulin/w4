// Friends and friend requests.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isAgentMxid, type Friend, type FriendRequest } from "@w4/events";
import type { AppContext } from "../context.js";
import type { Queryable } from "../db/connection.js";
import { userOf } from "../http/auth.js";
import { badRequest, conflict, forbidden, notFound, tooMany } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { accountByUserId, isBlockedEitherWay, type AccountRow } from "../profiles/repo.js";
import {
  areFriends,
  befriend,
  closePendingBetween,
  friendOf,
  hydrateRequests,
  listFriends,
  listRequests,
  pendingRequest,
  requestById,
  setDmRoom,
  unfriend,
  type RequestRow,
} from "./friends-repo.js";
import { RoomId, UserId } from "./ids.js";
import { announceFriendship } from "./notify.js";

const MAX_PENDING_OUTGOING = 200;

const SendRequest = z.object({ userId: UserId, message: z.string().trim().max(280).optional() });
const UserParam = z.object({ userId: UserId });
const IdParam = z.object({ id: z.string().max(64) });

/** Resolves another person's account from a user id (agents and self excluded). */
export async function otherPerson(sql: Queryable, meId: string, userId: string): Promise<AccountRow> {
  if (isAgentMxid(userId)) throw badRequest("not_a_person", "Agents can't be friends. Add them to a conversation instead.");
  const account = await accountByUserId(sql, userId);
  if (!account) throw notFound("We couldn't find that person.");
  if (account.id === meId) throw badRequest("is_self", "That's you.");
  return account;
}

const lockPair = (tx: Queryable, a: string, b: string) =>
  tx`select pg_advisory_xact_lock(hashtextextended(${`friends:${[a, b].sort().join(":")}`}, 0))`;

async function sendRequest(ctx: AppContext, meId: string, target: AccountRow, message: string) {
  return ctx.sql.begin(async (tx) => {
    await lockPair(tx, meId, target.id);
    if (await isBlockedEitherWay(tx, meId, target.id)) {
      throw forbidden("cannot_send_request", "You can't send a friend request to this person.");
    }
    if (await areFriends(tx, meId, target.id)) throw conflict("already_friends", "You're already friends.");

    const reverse = await pendingRequest(tx, target.id, meId);
    if (reverse) {
      // They already asked me: accept both ways.
      await closePendingBetween(tx, meId, target.id, "accepted");
      await befriend(tx, meId, target.id);
      const [row] = await tx<RequestRow[]>`
        insert into friend_requests (from_account, to_account, message, status)
        values (${meId}, ${target.id}, ${message}, 'accepted') returning *`;
      return { row: row as RequestRow, accepted: true };
    }
    const existing = await pendingRequest(tx, meId, target.id);
    if (existing) return { row: existing, accepted: false, duplicate: true };

    const [{ pending } = { pending: 0 }] = await tx<{ pending: number }[]>`
      select count(*)::int as pending from friend_requests where from_account = ${meId} and status = 'pending'`;
    if (pending >= MAX_PENDING_OUTGOING) throw tooMany("You have too many pending friend requests.");
    const [row] = await tx<RequestRow[]>`
      insert into friend_requests (from_account, to_account, message)
      values (${meId}, ${target.id}, ${message}) returning *`;
    return { row: row as RequestRow, accepted: false };
  });
}

async function hydrateOne(ctx: AppContext, row: RequestRow): Promise<FriendRequest> {
  const [request] = await hydrateRequests(ctx.sql, [row]);
  if (!request) throw notFound();
  return request;
}

export function registerFriendRoutes(app: FastifyInstance, ctx: AppContext): void {
  const auth = { auth: "user" as const };

  app.get("/friends", { config: auth }, async (req): Promise<Friend[]> => listFriends(ctx.sql, userOf(req).accountId));

  app.delete("/friends/:userId", { config: auth }, async (req) => {
    const me = userOf(req);
    const other = await otherPerson(ctx.sql, me.accountId, parse(UserParam, req.params).userId);
    if (!(await unfriend(ctx.sql, me.accountId, other.id))) throw notFound("You're not friends.");
    return { ok: true };
  });

  app.put("/friends/:userId/dm", { config: auth }, async (req): Promise<Friend> => {
    const me = userOf(req);
    const other = await otherPerson(ctx.sql, me.accountId, parse(UserParam, req.params).userId);
    const { roomId } = parse(z.object({ roomId: RoomId }), req.body);
    if (!(await setDmRoom(ctx.sql, me.accountId, other.id, roomId))) throw notFound("You're not friends.");
    return (await friendOf(ctx.sql, me.accountId, other.id)) as Friend;
  });

  app.get("/friends/requests", { config: auth }, async (req) => listRequests(ctx.sql, userOf(req).accountId));

  app.post("/friends/requests", { config: { ...auth, ...limit(60, "1 hour") } }, async (req, reply): Promise<FriendRequest> => {
    const me = userOf(req);
    const body = parse(SendRequest, req.body);
    const target = await otherPerson(ctx.sql, me.accountId, body.userId);
    const result = await sendRequest(ctx, me.accountId, target, body.message ?? "");
    const request = await hydrateOne(ctx, result.row);
    if (result.accepted) {
      await announceFriendship(ctx, me.accountId, target.id);
    } else if (!result.duplicate) {
      ctx.bus.publish(target.id, { type: "friend_request", request });
      ctx.bus.publish(me.accountId, { type: "friend_request", request });
    }
    return reply.status(result.duplicate ? 200 : 201).send(request);
  });

  const act = (action: "accept" | "decline" | "cancel") =>
    app.post(`/friends/requests/:id/${action}`, { config: auth }, async (req): Promise<FriendRequest> => {
      const me = userOf(req);
      const row = await requestById(ctx.sql, parse(IdParam, req.params).id);
      const mine = action === "cancel" ? row?.from_account === me.accountId : row?.to_account === me.accountId;
      if (!row || !mine) throw notFound("Friend request not found.");
      if (row.status !== "pending") throw conflict("not_pending", `This request was already ${row.status}.`);
      const status = action === "accept" ? "accepted" : action === "decline" ? "declined" : "cancelled";
      const updated = await ctx.sql.begin(async (tx) => {
        await lockPair(tx, row.from_account, row.to_account);
        const [next] = await tx<RequestRow[]>`
          update friend_requests set status = ${status}, updated_at = now()
          where id = ${row.id} and status = 'pending' returning *`;
        if (!next) throw conflict("not_pending", "This request is no longer pending.");
        if (status === "accepted") {
          await befriend(tx, row.from_account, row.to_account);
          await closePendingBetween(tx, row.from_account, row.to_account, "accepted");
        }
        return next;
      });
      if (status === "accepted") await announceFriendship(ctx, row.from_account, row.to_account);
      return hydrateOne(ctx, updated);
    });
  act("accept");
  act("decline");
  act("cancel");
}
