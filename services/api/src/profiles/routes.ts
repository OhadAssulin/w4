// Profiles: /me, PATCH /me, /me/onboarded, /profiles/:userId, /users/search.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HANDLE_RE, isAgentMxid, ProfileUpdate, type HandleCheck, type Me, type Profile } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { badRequest, conflict, notFound } from "../http/errors.js";
import { parse } from "../http/validate.js";
import { agentProfileByMxid } from "../registry/repo.js";
import { RoomId, UserId } from "../social/ids.js";
import { friendIds } from "../social/notify.js";
import { handleProblem } from "./handles.js";
import { accountById, accountByUserId, toMe, toProfile, type AccountRow } from "./repo.js";

const Update = ProfileUpdate.extend({
  displayName: z.string().trim().min(1).max(60).optional(),
  avatarUrl: z
    .string()
    .max(500)
    .regex(/^(mxc:\/\/[^\s]+|https:\/\/[^\s]+)$/, "must be an mxc:// or https:// URL")
    .nullable()
    .optional(),
  bio: z.string().trim().max(160).optional(),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HANDLE_RE, "3-24 characters: letters, numbers, _ and .")
    .optional(),
});

const Search = z.object({ q: z.string().trim().min(1).max(60), limit: z.coerce.number().int().min(1).max(50).default(20) });

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

async function meRow(ctx: AppContext, accountId: string): Promise<AccountRow> {
  const row = await accountById(ctx.sql, accountId);
  if (!row) throw notFound("Account not found.");
  return row;
}

export function registerProfileRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/me", { config: { auth: "user" } }, async (req): Promise<Me> => toMe(await meRow(ctx, userOf(req).accountId)));

  app.patch("/me", { config: { auth: "user" } }, async (req): Promise<Me> => {
    const me = userOf(req);
    const patch = parse(Update, req.body);
    if (patch.handle !== undefined) {
      const problem = handleProblem(patch.handle);
      if (problem) throw badRequest("handle_reserved", problem);
    }
    let row: AccountRow | undefined;
    try {
      [row] = await ctx.sql<AccountRow[]>`
        update accounts set
          display_name = coalesce(${patch.displayName ?? null}, display_name),
          handle = coalesce(${patch.handle ?? null}, handle),
          avatar_url = case when ${patch.avatarUrl !== undefined}::bool then ${patch.avatarUrl ?? null} else avatar_url end,
          bio = coalesce(${patch.bio ?? null}, bio),
          discoverable = coalesce(${patch.discoverable ?? null}::bool, discoverable),
          updated_at = now()
        where id = ${me.accountId}
        returning *`;
    } catch (err) {
      if ((err as { code?: string }).code === "23505") throw conflict("handle_taken", "That handle is taken.");
      throw err;
    }
    if (!row) throw notFound("Account not found.");

    if (patch.displayName && req.accessToken) {
      // Mirror to Matrix so other clients see the name too (the client also does this).
      await ctx.matrix.setDisplayName(req.accessToken, me.userId, row.display_name).catch((err: Error) => {
        req.log.warn({ err: { message: err.message } }, "could not mirror display name to Matrix");
      });
    }
    const profile = toProfile(row);
    for (const id of [me.accountId, ...(await friendIds(ctx.sql, me.accountId))]) {
      ctx.bus.publish(id, { type: "profile_updated", profile });
    }
    return toMe(row);
  });

  app.post("/me/onboarded", { config: { auth: "user" } }, async (req): Promise<Me> => {
    const me = userOf(req);
    const { personalAgentRoomId } = parse(z.object({ personalAgentRoomId: RoomId.nullable().optional() }), req.body);
    const [row] = await ctx.sql<AccountRow[]>`
      update accounts set onboarded = true,
        personal_agent_room_id = coalesce(${personalAgentRoomId ?? null}, personal_agent_room_id),
        updated_at = now()
      where id = ${me.accountId} returning *`;
    if (!row) throw notFound("Account not found.");
    return toMe(row);
  });

  app.get("/profiles/:userId", { config: { auth: "any" } }, async (req): Promise<Profile> => {
    const { userId } = parse(z.object({ userId: UserId }), req.params);
    if (isAgentMxid(userId)) {
      const agent = await agentProfileByMxid(ctx.sql, userId, ctx.config.serverName);
      if (!agent) throw notFound("We couldn't find that agent.");
      return agent;
    }
    const row = await accountByUserId(ctx.sql, userId);
    if (!row) throw notFound("We couldn't find that person.");
    return toProfile(row);
  });

  app.get("/handles/check", { config: { auth: "user" } }, async (req): Promise<HandleCheck> => {
    const { handle } = parse(z.object({ handle: Update.shape.handle.unwrap() }), req.query);
    const reason = handleProblem(handle);
    if (reason) return { status: "reserved", reason };
    const [owner] = await ctx.sql<{ id: string }[]>`select id from accounts where handle = ${handle}`;
    if (!owner) return { status: "available" };
    return { status: owner.id === userOf(req).accountId ? "yours" : "taken" };
  });

  app.get("/users/search", { config: { auth: "any" } }, async (req): Promise<Profile[]> => {
    const { q, limit } = parse(Search, req.query);
    const exact = q.replace(/^@/, "").toLowerCase();
    const term = escapeLike(exact);
    if (!term) return [];
    const viewer = req.principal?.kind === "user" ? req.principal.accountId : null;
    const rows = await ctx.sql<AccountRow[]>`
      select a.* from accounts a
      where (lower(a.handle) like ${`${term}%`} escape '\\'
             or lower(a.display_name) like ${`${term}%`} escape '\\'
             or lower(a.display_name) like ${`% ${term}%`} escape '\\')
        and (a.handle is not null or a.display_name <> '')
        and (${viewer}::uuid is null or (
          a.id <> ${viewer}::uuid
          and not exists (
            select 1 from blocks b
            where (b.blocker_id = a.id and b.blocked_id = ${viewer}::uuid)
               or (b.blocker_id = ${viewer}::uuid and b.blocked_id = a.id))))
      order by (lower(a.handle) = ${exact}) desc nulls last,
               (lower(a.handle) like ${`${term}%`} escape '\\') desc nulls last,
               lower(a.display_name), a.id
      limit ${limit}`;
    return rows.map(toProfile);
  });
}
