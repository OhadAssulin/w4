// Agent Store catalog, capabilities, and per-user installs.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AgentManifest, type AgentRecord, type CapabilityManifest } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { forbidden, notFound } from "../http/errors.js";
import { parse } from "../http/validate.js";
import { UserId } from "../social/ids.js";
import {
  agentById,
  agentByMxid,
  agentsForAccount,
  allCapabilities,
  capabilityById,
  catalog,
  toAgentRecord,
  toCapability,
  type AgentRow,
} from "./repo.js";

const IdParam = z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}$/, "invalid id") });
const CatalogQuery = z.object({
  category: AgentManifest.shape.category.unwrap().optional(),
  q: z.string().trim().max(60).optional(),
});

export function registerRegistryRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { serverName } = ctx.config;
  const viewerId = (req: { principal: { kind: string; accountId?: string } | null }) =>
    req.principal?.kind === "user" ? (req.principal.accountId ?? null) : null;
  const record = (row: AgentRow, viewer: string | null) => toAgentRecord(row, serverName, row.owner_id !== null && row.owner_id === viewer);

  app.get("/agents", async (req): Promise<AgentRecord[]> => {
    const filter = parse(CatalogQuery, req.query);
    return (await catalog(ctx.sql, filter)).map((row) => toAgentRecord(row, serverName, false));
  });

  app.get("/agents/by-mxid/:mxid", { config: { auth: "optional" } }, async (req): Promise<AgentRecord> => {
    const { mxid } = parse(z.object({ mxid: UserId }), req.params);
    const row = await agentByMxid(ctx.sql, mxid, serverName);
    if (!row) throw notFound("Agent not found.");
    return record(row, viewerId(req));
  });

  app.get("/agents/:id", { config: { auth: "optional" } }, async (req): Promise<AgentRecord> => {
    const row = await agentById(ctx.sql, parse(IdParam, req.params).id);
    if (!row) throw notFound("Agent not found.");
    return record(row, viewerId(req));
  });

  app.get("/capabilities", async (): Promise<CapabilityManifest[]> =>
    (await allCapabilities(ctx.sql)).map((row) => toCapability(row, false)),
  );

  app.get("/capabilities/:id", { config: { auth: "optional" } }, async (req): Promise<CapabilityManifest> => {
    const row = await capabilityById(ctx.sql, parse(IdParam, req.params).id);
    if (!row) throw notFound("Capability not found.");
    return toCapability(row, row.owner_id !== null && row.owner_id === viewerId(req));
  });

  app.get("/me/agents", { config: { auth: "user" } }, async (req): Promise<AgentRecord[]> => {
    const me = userOf(req).accountId;
    return (await agentsForAccount(ctx.sql, me)).map((row) => record(row, me));
  });

  app.post("/me/agents/:id/install", { config: { auth: "user" } }, async (req): Promise<AgentRecord> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const row = await agentById(ctx.sql, id);
    if (!row) throw notFound("Agent not found.");
    if (row.visibility === "private" && row.owner_id !== me) {
      throw forbidden("private_agent", "Only this agent's owner can add it.");
    }
    await ctx.sql`insert into agent_installs (account_id, agent_id) values (${me}, ${id}) on conflict do nothing`;
    return record((await agentById(ctx.sql, id)) ?? row, me);
  });

  app.delete("/me/agents/:id/install", { config: { auth: "user" } }, async (req) => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    await ctx.sql`delete from agent_installs where account_id = ${me} and agent_id = ${id}`;
    return { ok: true };
  });
}
