// Gateway-only endpoints (Bearer GATEWAY_SHARED_SECRET) and the public
// agent-token login used by @w4/agent-sdk.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { agentLocalpart, InvitePolicyRequest, type AgentLoginResult, type InvitePolicyDecision, type InternalAgent, type InternalCapability } from "@w4/events";
import type { AppContext } from "../context.js";
import { forbidden, notFound, unauthorized } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { AGENT_TOKEN, hashAgentToken, openWebhookSecret } from "./credentials.js";
import { invitePolicy } from "./policy.js";
import { agentById, agentMxid, agentsByRuntime, allCapabilities, toAgentRecord, toCapability, type AgentRow } from "./repo.js";

const RUNTIMES = ["hosted", "webhook", "sdk", "mcp"] as const;
/** Runtimes whose Matrix session the gateway (or W4's MCP server) runs. */
const GATEWAY_RUNTIMES = new Set(["hosted", "webhook", "mcp"]);
/** Runtimes that log in with their own agent token. */
const SELF_RUNTIMES = new Set(["sdk", "mcp"]);

const RuntimeQuery = z.object({
  runtime: z
    .string()
    .default("hosted,webhook")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.enum(RUNTIMES)).min(1)),
});

export function registerInternalRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { serverName, homeserverPublicUrl } = ctx.config;
  const internal = { auth: "internal" as const };

  const login = async (row: AgentRow): Promise<AgentLoginResult> => ({
    matrixLoginToken: await ctx.tokens.issue(agentLocalpart(row.id)),
    homeserverUrl: homeserverPublicUrl,
    mxid: agentMxid(row.id, serverName),
  });

  app.get("/internal/agents", { config: internal }, async (req): Promise<InternalAgent[]> => {
    const { runtime } = parse(RuntimeQuery, req.query);
    const rows = await agentsByRuntime(ctx.sql, runtime);
    return rows.map((row) => {
      const agent: InternalAgent = toAgentRecord(row, serverName, true);
      if (row.runtime_type === "webhook" && row.webhook_secret_enc) {
        try {
          agent.webhookSecret = openWebhookSecret(ctx.secrets, row.id, row.webhook_secret_enc);
        } catch {
          // e.g. API_SESSION_SECRET changed: the developer must rotate. Don't break the whole list.
          req.log.error({ agentId: row.id }, "webhook secret could not be opened");
        }
      }
      return agent;
    });
  });

  app.get("/internal/capabilities", { config: internal }, async (): Promise<InternalCapability[]> =>
    (await allCapabilities(ctx.sql)).map((row) => toCapability(row, true)),
  );

  app.post("/internal/agents/:id/login", { config: internal }, async (req): Promise<AgentLoginResult> => {
    const { id } = parse(z.object({ id: z.string().max(40) }), req.params);
    const row = await agentById(ctx.sql, id);
    if (!row) throw notFound("Agent not found.");
    if (!GATEWAY_RUNTIMES.has(row.runtime_type)) {
      throw forbidden("runtime_not_allowed", "SDK agents hold their own keys; the gateway can't log in as them.");
    }
    return login(row);
  });

  // The homeserver's policy module asks before any invite that involves an agent.
  app.post("/internal/policy/invite", { config: { ...internal, rateLimit: false } }, async (req): Promise<InvitePolicyDecision> => {
    const body = parse(InvitePolicyRequest, req.body);
    const decision = await invitePolicy(ctx.sql, { ...body, serverName });
    if (!decision.allow) req.log.info({ inviter: body.inviter, invitee: body.invitee, reason: decision.reason }, "invite refused");
    return decision;
  });

  app.post("/agent-auth/login", { config: limit(30, "1 minute") }, async (req): Promise<AgentLoginResult> => {
    const { agentToken } = parse(z.object({ agentToken: z.string().max(100) }), req.body);
    if (!AGENT_TOKEN.test(agentToken)) throw unauthorized("Invalid agent token.");
    const rows = await ctx.sql<{ agent_id: string }[]>`
      select agent_id from agent_credentials where token_hash = ${hashAgentToken(agentToken)}`;
    const row = rows[0] ? await agentById(ctx.sql, rows[0].agent_id) : null;
    if (!row) throw unauthorized("Invalid agent token.");
    if (!SELF_RUNTIMES.has(row.runtime_type)) {
      throw forbidden("runtime_not_allowed", "This agent is run by the W4 gateway. Switch its runtime to sdk or mcp to connect it yourself.");
    }
    return login(row);
  });
}
