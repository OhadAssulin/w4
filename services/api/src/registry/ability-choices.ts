// Each person decides which of an agent's abilities they use: free ones are on
// until they switch them off; a paid one is on once they accept its price
// (simulated billing, like paid agents). The agent counts uses of per-use ones.
//   PUT  /me/agents/:id/abilities/:name     { enabled, accept? } → MyInstall
//   POST /agent-api/abilities/:name/uses    { userId } → { uses }   (the agent)
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ABILITY_NAME_RE, AbilityToggle, isPaid, priceLabel, type AbilityChoice, type AgentAbility, type MyInstall } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { ApiError, forbidden, notFound, unauthorized } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { UserId } from "../social/ids.js";
import { checkAcceptedPrice } from "./billing.js";
import { abilitiesOf, installOf, installOfUser, toMyInstall } from "./installs-repo.js";
import { IdParam, requireAgent } from "./route-helpers.js";

const AbilityParams = IdParam.extend({ name: z.string().regex(ABILITY_NAME_RE, "invalid ability") });

function abilityOf(abilities: AgentAbility[] | undefined, name: string): AgentAbility {
  const a = (abilities ?? []).find((x) => x.name === name);
  if (!a) throw notFound("This agent has no such ability.");
  return a;
}

/** 402 with the ability's price, so the client can show it and ask again. */
const abilityPaymentRequired = (a: AgentAbility) =>
  new ApiError(402, "payment_required", `"${a.name}" costs ${priceLabel(a.pricing!)}. Confirm the price to turn it on.`);

/** A paid ability its own developer uses: nothing to pay. */
const ownerPlan = () => ({
  type: "free" as const,
  amount: 0,
  currency: "USD",
  label: "Free for you (your agent)",
  provider: "owner",
  reference: "owner",
  acceptedAt: new Date().toISOString(),
  trialEndsAt: null,
  renewsAt: null,
});

export function registerAbilityChoiceRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.put("/me/agents/:id/abilities/:name", { config: { auth: "user" as const, ...limit(120, "1 hour") } }, async (req): Promise<MyInstall> => {
    const me = userOf(req).accountId;
    const { id, name } = parse(AbilityParams, req.params);
    const body = parse(AbilityToggle, req.body);
    const agent = await requireAgent(ctx.sql, id);
    const row = await installOf(ctx.sql, me, id);
    if (!row) throw notFound("Add this agent first.");
    const ability = abilityOf(agent.manifest.abilities, name);
    const choices = abilitiesOf(row);
    const current: AbilityChoice = choices[name] ?? { enabled: false, plan: null, uses: 0 };
    const priced = Boolean(ability.pricing && isPaid(ability.pricing));
    // Developers use their own agents' abilities for free (a plan that says so).
    const own = agent.owner_id === me;
    const paid = priced && !own;
    let next: AbilityChoice = { ...current, enabled: body.enabled };
    if (priced && own && body.enabled && !current.plan) next = { ...next, plan: ownerPlan() };
    if (paid && body.enabled && !current.plan) {
      try {
        checkAcceptedPrice(ability.pricing!, { accept: body.accept });
      } catch {
        throw abilityPaymentRequired(ability);
      }
      next = { ...next, plan: (await ctx.billing.purchase({ accountId: me, agentId: id, pricing: ability.pricing! })).plan };
    }
    // Switching off a subscription stops it; a one-time unlock or a per-use price stays accepted.
    if (!body.enabled && current.plan?.type === "subscription") {
      await ctx.billing.cancel(current.plan);
      next = { ...next, plan: null };
    }
    await ctx.sql`
      update agent_installs set abilities = jsonb_set(abilities, ${[name]}::text[], ${ctx.sql.json(next as never)}), updated_at = now()
      where account_id = ${me} and agent_id = ${id}`;
    return toMyInstall((await installOf(ctx.sql, me, id))!);
  });

  app.post("/agent-api/abilities/:name/uses", { config: { auth: "any" as const, ...limit(600, "1 minute") } }, async (req): Promise<{ uses: number }> => {
    const p = req.principal;
    if (!p) throw unauthorized();
    if (p.kind !== "agent") throw forbidden("agents_only", "Only agents can call this endpoint.");
    const { name } = parse(z.object({ name: z.string().regex(ABILITY_NAME_RE) }), req.params);
    const { userId } = parse(z.object({ userId: UserId }), req.body);
    const row = await installOfUser(ctx.sql, p.agentId, userId);
    const choice = row ? abilitiesOf(row)[name] : undefined;
    if (!row || !choice?.plan) throw forbidden("not_purchased", "This person hasn't turned that ability on.");
    const [updated] = await ctx.sql<{ uses: number }[]>`
      update agent_installs
      set abilities = jsonb_set(abilities, ${[name, "uses"]}::text[], to_jsonb(coalesce((abilities->${name}->>'uses')::int, 0) + 1)), updated_at = now()
      where account_id = ${row.account_id} and agent_id = ${p.agentId}
      returning (abilities->${name}->>'uses')::int as uses`;
    return { uses: updated?.uses ?? choice.uses + 1 };
  });
}
