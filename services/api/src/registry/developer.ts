// Developer endpoints: register, update, delete agents and capabilities.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AgentManifest, CapabilityManifest, configFieldsProblem, isPaid, priceLabel, type AgentCredentials, type AgentRecord } from "@w4/events";
import type { AppContext } from "../context.js";
import type { Queryable } from "../db/connection.js";
import { userOf } from "../http/auth.js";
import { badRequest, conflict, notFound, tooMany } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { RESERVED_REGISTRY_IDS } from "../seed/ids.js";
import { issueCredentials, newWebhookSecret, sealWebhookSecret } from "./credentials.js";
import { agentById, toAgentRecord, toCapability, type AgentRow, type CapabilityRow } from "./repo.js";
import { endpointProblem } from "./validation.js";

const MAX_AGENTS_PER_OWNER = 25;
const MAX_CAPABILITIES_PER_OWNER = 25;
const IdParam = z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}$/, "invalid id") });
/** Everything but the id may change. */
const AgentPatch = z.record(z.string(), z.unknown());

const reservedId = (id: string) => RESERVED_REGISTRY_IDS.has(id) || /^(web4|w4|official)-/.test(id);

/** Server-side rules on top of the AgentManifest schema. */
async function checkManifest(ctx: AppContext, manifest: AgentManifest): Promise<AgentManifest> {
  const runtime = manifest.runtime;
  if (runtime.type === "webhook") {
    const problem = endpointProblem(runtime.url, ctx.config.isProduction);
    if (problem) throw badRequest("invalid_webhook_url", `runtime.url ${problem}.`);
  }
  if (runtime.type === "hosted" && runtime.capabilities.length) {
    const found = await ctx.sql<{ id: string }[]>`select id from capabilities where id = any(${runtime.capabilities}::text[])`;
    const missing = runtime.capabilities.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) throw badRequest("unknown_capability", `Unknown capabilities: ${missing.join(", ")}.`);
  }
  if (/^(https?|mxc):/.test(manifest.avatar) && !/^(https|mxc):\/\/\S+$/.test(manifest.avatar)) {
    throw badRequest("invalid_avatar", "avatar must be an emoji or an https:// or mxc:// URL.");
  }
  const shot = manifest.screenshots.find((s) => !imageUrlOk(s.url, ctx.config.isProduction));
  if (shot) throw badRequest("invalid_screenshot", "Screenshots must be https:// or mxc:// image URLs.");
  const picture = manifest.pictures.find((p) => !imageUrlOk(p.url, ctx.config.isProduction));
  if (picture) throw badRequest("invalid_picture", "Profile pictures must be https:// or mxc:// image URLs.");
  const fields = configFieldsProblem(manifest.config);
  if (fields) throw badRequest("invalid_config", fields);
  // Only W4 verifies publishers. Paid prices get the canonical label, so a listing can't misstate its price.
  return { ...manifest, pricing: checkPricing(manifest.pricing), publisher: { ...manifest.publisher, verified: false } };
}

const imageUrlOk = (url: string, isProduction: boolean) =>
  /^mxc:\/\/[^/\s]+\/[^/\s]+$/.test(url) || (url.startsWith("https://") ? !endpointProblem(url, isProduction) : !isProduction && /^http:\/\/\S+$/.test(url));

function checkPricing(p: AgentManifest["pricing"]): AgentManifest["pricing"] {
  const priced = p.type === "one_time" || p.type === "subscription" || p.type === "usage";
  if (priced && !p.amount) throw badRequest("invalid_pricing", `A ${p.type.replace("_", "-")} price needs an amount above zero.`);
  if (p.type === "usage" && !p.unit) throw badRequest("invalid_pricing", "Usage pricing needs a unit, like \"task\" or \"report\".");
  if (!isPaid(p)) return { ...p, amount: undefined, period: undefined, unit: undefined, trialDays: 0 };
  const period = p.type === "subscription" ? (p.period ?? "month") : undefined;
  const trialDays = p.type === "subscription" ? p.trialDays : 0;
  const clean = { ...p, period, trialDays, unit: p.type === "usage" ? p.unit : undefined };
  return { ...clean, label: priceLabel(clean) };
}

async function ownedAgent(sql: Queryable, accountId: string, id: string): Promise<AgentRow> {
  const row = await agentById(sql, id);
  if (!row || row.first_party || row.owner_id !== accountId) throw notFound("Agent not found.");
  return row;
}

export function registerDeveloperRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { serverName, homeserverPublicUrl } = ctx.config;
  const env = { serverName, homeserverUrl: homeserverPublicUrl };
  const config = { auth: "user" as const };

  app.post("/developer/agents", { config: { ...config, ...limit(20, "1 hour") } }, async (req, reply) => {
    const me = userOf(req).accountId;
    const manifest = await checkManifest(ctx, parse(AgentManifest, req.body));
    if (reservedId(manifest.id)) throw conflict("agent_id_taken", "That agent id is reserved.");

    const credentials: AgentCredentials = await ctx.sql.begin(async (tx) => {
      const [{ owned } = { owned: 0 }] = await tx<{ owned: number }[]>`
        select count(*)::int as owned from agents where owner_id = ${me} and deleted_at is null`;
      if (owned >= MAX_AGENTS_PER_OWNER) throw tooMany(`You can register up to ${MAX_AGENTS_PER_OWNER} agents.`);
      const inserted = await tx`
        insert into agents (id, manifest, name, category, visibility, runtime_type, owner_id)
        values (${manifest.id}, ${tx.json(manifest as never)}, ${manifest.name}, ${manifest.category},
                ${manifest.visibility}, ${manifest.runtime.type}, ${me})
        on conflict (id) do nothing returning id`;
      if (!inserted.length) throw conflict("agent_id_taken", "That agent id is taken.");
      // The developer's own agent shows up in their list right away.
      await tx`insert into agent_installs (account_id, agent_id) values (${me}, ${manifest.id}) on conflict do nothing`;
      return issueCredentials(tx, ctx.secrets, { id: manifest.id, runtimeType: manifest.runtime.type }, env);
    });
    const row = (await agentById(ctx.sql, manifest.id)) as AgentRow;
    return reply.status(201).send({ agent: toAgentRecord(row, serverName, true), credentials });
  });

  app.patch("/developer/agents/:id", { config }, async (req): Promise<AgentRecord> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const current = await ownedAgent(ctx.sql, me, id);
    const patch = parse(AgentPatch, req.body);
    const manifest = await checkManifest(ctx, parse(AgentManifest, { ...current.manifest, ...patch, id }));
    const needsSecret = manifest.runtime.type === "webhook" && !current.webhook_secret_enc;
    await ctx.sql`
      update agents set manifest = ${ctx.sql.json(manifest as never)}, name = ${manifest.name},
        category = ${manifest.category}, visibility = ${manifest.visibility}, runtime_type = ${manifest.runtime.type},
        webhook_secret_enc = ${needsSecret ? sealWebhookSecret(ctx.secrets, id, newWebhookSecret()) : current.webhook_secret_enc},
        updated_at = now()
      where id = ${id}`;
    // A new webhook secret is only ever revealed by POST /developer/agents/:id/rotate.
    return toAgentRecord((await agentById(ctx.sql, id)) as AgentRow, serverName, true);
  });

  app.delete("/developer/agents/:id", { config }, async (req) => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    await ownedAgent(ctx.sql, me, id);
    await ctx.sql.begin(async (tx) => {
      // Soft delete: the id and its Matrix user are never handed to someone else.
      await tx`update agents set deleted_at = now(), webhook_secret_enc = null, updated_at = now() where id = ${id}`;
      await tx`delete from agent_credentials where agent_id = ${id}`;
      await tx`delete from agent_installs where agent_id = ${id}`;
    });
    return { ok: true };
  });

  app.post("/developer/agents/:id/rotate", { config: { ...config, ...limit(20, "1 hour") } }, async (req): Promise<AgentCredentials> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const row = await ownedAgent(ctx.sql, me, id);
    return issueCredentials(ctx.sql, ctx.secrets, { id, runtimeType: row.runtime_type }, env);
  });

  app.post("/developer/capabilities", { config: { ...config, ...limit(20, "1 hour") } }, async (req, reply) => {
    const me = userOf(req).accountId;
    const body = parse(CapabilityManifest, req.body);
    if (reservedId(body.id)) throw conflict("capability_id_taken", "That capability id is reserved.");
    const problem = endpointProblem(body.mcpUrl, ctx.config.isProduction);
    if (problem) throw badRequest("invalid_mcp_url", `mcpUrl ${problem}.`);
    const manifest: CapabilityManifest = { ...body, publisher: { ...body.publisher, verified: false } };

    const row = await ctx.sql.begin(async (tx) => {
      const [{ owned } = { owned: 0 }] = await tx<{ owned: number }[]>`
        select count(*)::int as owned from capabilities where owner_id = ${me}`;
      if (owned >= MAX_CAPABILITIES_PER_OWNER) throw tooMany(`You can register up to ${MAX_CAPABILITIES_PER_OWNER} capabilities.`);
      const [inserted] = await tx<CapabilityRow[]>`
        insert into capabilities (id, manifest, owner_id) values (${manifest.id}, ${tx.json(manifest as never)}, ${me})
        on conflict (id) do nothing returning id, manifest, owner_id, first_party`;
      if (!inserted) throw conflict("capability_id_taken", "That capability id is taken.");
      return inserted;
    });
    return reply.status(201).send(toCapability(row, true));
  });
}
