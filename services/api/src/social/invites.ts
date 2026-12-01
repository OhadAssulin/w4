// Invite links (w4://invite/<token>): 14-day, multi-use, stored hashed.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CreateInvite, type Friend, type Invite } from "@w4/events";
import type { AppContext } from "../context.js";
import type { Queryable } from "../db/connection.js";
import { userOf } from "../http/auth.js";
import { badRequest, forbidden, notFound, tooMany } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { randomToken, sha256Hex } from "../lib/crypto.js";
import { accountById, isBlockedEitherWay, toProfile } from "../profiles/repo.js";
import { areFriends, befriend, closePendingBetween, friendOf } from "./friends-repo.js";
import { RoomId } from "./ids.js";
import { announceFriendship } from "./notify.js";

export const INVITE_TTL_DAYS = 14;
const MAX_INVITES_PER_DAY = 100;

const CreateBody = CreateInvite.extend({ roomId: RoomId.optional(), roomName: z.string().trim().max(100).optional() });
const TokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{22}$/, "invalid invite token") });

/** 16 random bytes -> exactly 22 base64url characters. */
export const newInviteToken = () => randomToken(16);
export const inviteUrl = (token: string) => `w4://invite/${token}`;

interface InviteRow {
  token_hash: string;
  inviter_id: string;
  room_id: string | null;
  room_name: string | null;
  expires_at: Date;
}

async function liveInvite(sql: Queryable, token: string): Promise<InviteRow> {
  const rows = await sql<InviteRow[]>`
    select * from invites where token_hash = ${sha256Hex(token)} and expires_at > now()`;
  if (!rows[0]) throw notFound("This invite link has expired or doesn't exist.");
  return rows[0];
}

async function toInvite(sql: Queryable, token: string, row: InviteRow): Promise<Invite> {
  const inviter = await accountById(sql, row.inviter_id);
  if (!inviter) throw notFound("This invite link has expired or doesn't exist.");
  return {
    token,
    url: inviteUrl(token),
    inviter: toProfile(inviter),
    roomName: row.room_name,
    expiresAt: row.expires_at.toISOString(),
  };
}

export function registerInviteRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post("/invites", { config: { auth: "user" } }, async (req, reply): Promise<Invite> => {
    const me = userOf(req);
    const body = parse(CreateBody, req.body);
    const [{ today } = { today: 0 }] = await ctx.sql<{ today: number }[]>`
      select count(*)::int as today from invites
      where inviter_id = ${me.accountId} and created_at > now() - interval '1 day'`;
    if (today >= MAX_INVITES_PER_DAY) throw tooMany("You've created a lot of invites today. Try again tomorrow.");
    const token = newInviteToken();
    const [row] = await ctx.sql<InviteRow[]>`
      insert into invites (token_hash, inviter_id, room_id, room_name, expires_at)
      values (${sha256Hex(token)}, ${me.accountId}, ${body.roomId ?? null}, ${body.roomName || null},
              now() + make_interval(days => ${INVITE_TTL_DAYS}))
      returning *`;
    return reply.status(201).send(await toInvite(ctx.sql, token, row as InviteRow));
  });

  app.get("/invites/:token", { config: limit(60, "1 minute") }, async (req): Promise<Invite> => {
    const { token } = parse(TokenParam, req.params);
    return toInvite(ctx.sql, token, await liveInvite(ctx.sql, token));
  });

  app.post("/invites/:token/redeem", { config: { auth: "user", ...limit(30, "1 hour") } }, async (req): Promise<{ friend: Friend }> => {
    const me = userOf(req);
    const { token } = parse(TokenParam, req.params);
    const invite = await liveInvite(ctx.sql, token);
    if (invite.inviter_id === me.accountId) throw badRequest("own_invite", "This is your own invite link.");
    if (await isBlockedEitherWay(ctx.sql, me.accountId, invite.inviter_id)) {
      throw forbidden("cannot_redeem", "This invite can't be used.");
    }

    const { firstTime, newFriends } = await ctx.sql.begin(async (tx) => {
      const redeemed = await tx`
        insert into invite_redemptions (token_hash, account_id) values (${invite.token_hash}, ${me.accountId})
        on conflict do nothing returning 1`;
      const already = await areFriends(tx, me.accountId, invite.inviter_id);
      if (!already) {
        await befriend(tx, me.accountId, invite.inviter_id);
        await closePendingBetween(tx, me.accountId, invite.inviter_id, "accepted");
      }
      return { firstTime: redeemed.length > 0, newFriends: !already };
    });

    if (newFriends) await announceFriendship(ctx, me.accountId, invite.inviter_id);
    const meRow = await accountById(ctx.sql, me.accountId);
    if (firstTime && invite.room_id && meRow) {
      ctx.bus.publish(invite.inviter_id, { type: "invite_redeemed", roomId: invite.room_id, profile: toProfile(meRow) });
    }
    return { friend: (await friendOf(ctx.sql, me.accountId, invite.inviter_id)) as Friend };
  });
}
