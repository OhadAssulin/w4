// The agent's side of the store, authenticated with the agent's own Matrix
// access token (any runtime: SDK, webhook and hosted agents all have one):
//   GET  /agent-api/installs          everyone who added it, with their settings
//   GET  /agent-api/installs/:userId  one person
//   POST /agent-api/outreach          may I contact these people/agents/groups for this person?
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { isEntitled, OutreachRequest, type AgentInstallation, type OutreachDecision, type OutreachTarget } from "@w4/events";
import type { AppContext } from "../context.js";
import { forbidden, notFound, unauthorized } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { randomToken } from "../lib/crypto.js";
import { UserId } from "../social/ids.js";
import { installOfUser, installsOfAgent, toAgentInstallation } from "./installs-repo.js";
import { classifyTarget, decideTarget, factsFor } from "./policy.js";
import { agentById, type AgentRow } from "./repo.js";

/** How long an outreach grant lets the agent's invites through. */
export const GRANT_TTL_MS = 15 * 60_000;

function agentOf(req: FastifyRequest): string {
  const p = req.principal;
  if (!p) throw unauthorized();
  if (p.kind !== "agent") throw forbidden("agents_only", "Only agents can call this endpoint.");
  return p.agentId;
}

export function registerAgentApiRoutes(app: FastifyInstance, ctx: AppContext): void {
  const config = { auth: "any" as const };
  const { serverName } = ctx.config;

  const self = async (req: FastifyRequest): Promise<AgentRow> => {
    const row = await agentById(ctx.sql, agentOf(req));
    if (!row) throw notFound("Agent not found.");
    return row;
  };

  app.get("/agent-api/installs", { config }, async (req): Promise<AgentInstallation[]> => {
    const agent = await self(req);
    return (await installsOfAgent(ctx.sql, agent.id)).map((row) => toAgentInstallation(row, ctx.secrets));
  });

  app.get("/agent-api/installs/:userId", { config }, async (req): Promise<AgentInstallation> => {
    const agent = await self(req);
    const { userId } = parse(z.object({ userId: UserId }), req.params);
    const row = await installOfUser(ctx.sql, agent.id, userId);
    if (!row) throw notFound("This person hasn't added you.");
    return toAgentInstallation(row, ctx.secrets);
  });

  app.post("/agent-api/outreach", { config: { ...config, ...limit(60, "1 minute") } }, async (req): Promise<OutreachDecision> => {
    const agent = await self(req);
    const body = parse(OutreachRequest, req.body);
    const owner = await installOfUser(ctx.sql, agent.id, body.onBehalfOf);
    if (!owner) throw forbidden("not_installed", `${body.onBehalfOf} hasn't added ${agent.manifest.name}.`);
    if (!isEntitled(owner.status)) throw forbidden("not_entitled", `${owner.display_name || "This person"}'s plan for ${agent.manifest.name} isn't active.`);
    const permissions = toAgentInstallation(owner, ctx.secrets).permissions;

    const targets: OutreachTarget[] = [];
    for (const raw of [...body.people, ...body.agents, ...body.groups]) {
      const c = classifyTarget(raw, serverName);
      if (!c) {
        targets.push({ target: raw, kind: "person", allowed: false, reason: "That isn't a person, an agent or a group." });
        continue;
      }
      targets.push(decideTarget(permissions, c, await factsFor(ctx.sql, c, { agent, owner })));
    }
    let grantId: string | null = null;
    let expiresAt: Date | null = null;
    if (targets.some((t) => t.allowed)) {
      grantId = `og_${randomToken(12)}`;
      expiresAt = new Date(Date.now() + GRANT_TTL_MS);
      // Invites need a grant row; groups don't (the agent is already a member there).
      for (const t of targets.filter((x) => x.allowed && x.kind !== "group")) {
        await ctx.sql`
          insert into agent_outreach_grants (id, agent_id, account_id, target, kind, expires_at)
          values (${grantId}, ${agent.id}, ${owner.account_id}, ${t.target}, ${t.kind}, ${expiresAt})
          on conflict do nothing`;
      }
    }
    // Old grants are useless; sweep them now and then.
    if (Math.random() < 0.05) await ctx.sql`delete from agent_outreach_grants where expires_at < now() - interval '1 day'`;
    return {
      allowed: targets.length > 0 && targets.every((t) => t.allowed),
      grantId,
      expiresAt: expiresAt?.toISOString() ?? null,
      targets,
    };
  });
}
