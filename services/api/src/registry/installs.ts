// "My agents": adding an agent (paying for it when it isn't free), the
// settings you choose for it, whom it may talk to for you, and removing it.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  AgentPermissions,
  AgentPersona,
  applySettings,
  defaultSettings,
  InstallRequest,
  isPaid,
  SettingsPatch,
  type AgentRecord,
  type ConfigValue,
  type MyInstall,
} from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { ApiError, badRequest, forbidden, notFound } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { checkAcceptedPrice } from "./billing.js";
import { installOf, installsOfAccount, sealSetting, toMyInstall, type InstallRow } from "./installs-repo.js";
import { agentById, toAgentRecord, type AgentRow } from "./repo.js";

const IdParam = z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}$/, "invalid id") });

/** Only what's set is kept (an empty name means "call it by its type"). */
function checkPersona(p: AgentPersona): AgentPersona {
  const name = p.name?.trim();
  return { ...(name ? { name } : {}), ...(p.gender ? { gender: p.gender } : {}), ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) };
}

/** People are Matrix user ids, groups are room ids. */
function checkPermissions(p: AgentPermissions): AgentPermissions {
  const bad = p.people.allow.find((id) => !/^@[^:\s]+:\S+$/.test(id)) ?? p.groups.allow.find((id) => !/^![^\s]+$/.test(id));
  if (bad) throw badRequest("invalid_permissions", `"${bad}" isn't a person or a group.`);
  const dedupe = <T>(xs: T[]) => [...new Set(xs)];
  return {
    people: { ...p.people, allow: dedupe(p.people.allow) },
    groups: { ...p.groups, allow: dedupe(p.groups.allow) },
    agents: { ...p.agents, allow: dedupe(p.agents.allow) },
  };
}

async function writePersona(ctx: AppContext, accountId: string, agentId: string, persona: AgentPersona): Promise<void> {
  await ctx.sql`
    update agent_installs set persona = ${ctx.sql.json(checkPersona(persona) as never)}, updated_at = now()
    where account_id = ${accountId} and agent_id = ${agentId}`;
}

/** PUT /me/agents/:id/persona: the name, gender and picture you give your agent (others see them where it takes part). */
function registerPersonaRoute(app: FastifyInstance, ctx: AppContext): void {
  app.put("/me/agents/:id/persona", { config: { auth: "user" as const, ...limit(120, "1 hour") } }, async (req): Promise<MyInstall> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const persona = parse(AgentPersona, req.body);
    if (!(await installOf(ctx.sql, me, id))) throw notFound("Add this agent first.");
    await writePersona(ctx, me, id, persona);
    const row = await installOf(ctx.sql, me, id);
    return toMyInstall(row!);
  });
}

export function registerInstallRoutes(app: FastifyInstance, ctx: AppContext): void {
  registerPersonaRoute(app, ctx);
  const { serverName } = ctx.config;
  const user = { auth: "user" as const };

  const loadAgent = async (id: string): Promise<AgentRow> => {
    const row = await agentById(ctx.sql, id);
    if (!row) throw notFound("Agent not found.");
    return row;
  };
  const loadInstall = async (accountId: string, agentId: string): Promise<InstallRow> => {
    const row = await installOf(ctx.sql, accountId, agentId);
    if (!row) throw notFound("Add this agent first.");
    return row;
  };
  const view = async (accountId: string, agentId: string): Promise<MyInstall> => toMyInstall(await loadInstall(accountId, agentId));
  const savePersona = (accountId: string, agentId: string, persona: AgentPersona) => writePersona(ctx, accountId, agentId, persona);

  app.get("/me/installs", { config: user }, async (req): Promise<MyInstall[]> =>
    (await installsOfAccount(ctx.sql, userOf(req).accountId)).map(toMyInstall),
  );

  app.post("/me/agents/:id/install", { config: { ...user, ...limit(30, "1 hour") } }, async (req): Promise<{ agent: AgentRecord; install: MyInstall }> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const body = parse(InstallRequest, req.body);
    const agent = await loadAgent(id);
    const own = agent.owner_id === me;
    if (agent.visibility === "private" && !own) throw forbidden("private_agent", "Only this agent's owner can add it.");
    if (!(await installOf(ctx.sql, me, id))) {
      // Developers use their own agents for free.
      const pricing = agent.manifest.pricing;
      const paid = isPaid(pricing) && !own;
      if (paid) checkAcceptedPrice(pricing, body);
      const purchase = paid ? await ctx.billing.purchase({ accountId: me, agentId: id, pricing }) : null;
      const settings = defaultSettings(agent.manifest.config ?? []);
      const persona = checkPersona(body.persona ?? {});
      await ctx.sql`
        insert into agent_installs (account_id, agent_id, status, plan, settings, persona)
        values (${me}, ${id}, ${purchase?.status ?? "active"}, ${purchase ? ctx.sql.json(purchase.plan as never) : null},
                ${ctx.sql.json(settings as never)}, ${ctx.sql.json(persona as never)})
        on conflict do nothing`;
    } else if (body.persona) {
      await savePersona(me, id, body.persona);
    }
    const fresh = (await agentById(ctx.sql, id)) ?? agent;
    return { agent: toAgentRecord(fresh, serverName, own), install: await view(me, id) };
  });

  app.delete("/me/agents/:id/install", { config: user }, async (req) => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const row = await installOf(ctx.sql, me, id);
    if (row) {
      const plan = toMyInstall(row).plan;
      if (plan) await ctx.billing.cancel(plan);
      await ctx.sql.begin(async (tx) => {
        await tx`delete from agent_installs where account_id = ${me} and agent_id = ${id}`;
        await tx`delete from agent_outreach_grants where account_id = ${me} and agent_id = ${id}`;
      });
    }
    return { ok: true };
  });

  app.put("/me/agents/:id/settings", { config: { ...user, ...limit(120, "1 hour") } }, async (req): Promise<MyInstall> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const { settings: patch } = parse(SettingsPatch, req.body);
    const [agent, row] = await Promise.all([loadAgent(id), loadInstall(me, id)]);
    const fields = agent.manifest.config ?? [];
    const result = applySettings(fields, row.settings ?? {}, patch, Object.keys(row.secrets ?? {}));
    if (!result.ok) {
      const [first] = Object.values(result.errors);
      throw new ApiError(400, "invalid_settings", first ?? "Check the settings.");
    }
    const plain: Record<string, ConfigValue> = {};
    const secrets: Record<string, string> = {};
    for (const f of fields) {
      const value = result.values[f.key];
      if (f.type !== "secret") {
        if (value !== undefined) plain[f.key] = value;
      } else if (f.key in patch) {
        if (value !== undefined) secrets[f.key] = sealSetting(ctx.secrets, me, id, f.key, String(value));
      } else {
        const kept = row.secrets?.[f.key];
        if (kept) secrets[f.key] = kept;
      }
    }
    await ctx.sql`
      update agent_installs set settings = ${ctx.sql.json(plain as never)}, secrets = ${ctx.sql.json(secrets as never)}, updated_at = now()
      where account_id = ${me} and agent_id = ${id}`;
    return view(me, id);
  });

  app.put("/me/agents/:id/permissions", { config: { ...user, ...limit(120, "1 hour") } }, async (req): Promise<MyInstall> => {
    const me = userOf(req).accountId;
    const { id } = parse(IdParam, req.params);
    const permissions = checkPermissions(parse(AgentPermissions, req.body));
    await loadInstall(me, id);
    await ctx.sql`
      update agent_installs set permissions = ${ctx.sql.json(permissions as never)}, updated_at = now()
      where account_id = ${me} and agent_id = ${id}`;
    // Narrowing permissions takes effect at once: drop grants they no longer cover.
    await ctx.sql`delete from agent_outreach_grants where account_id = ${me} and agent_id = ${id}`;
    return view(me, id);
  });
}
