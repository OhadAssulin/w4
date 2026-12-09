// Abilities: what the agent is good at, offered in W4's @ menu as "@Noa:shortlist".
// Declared in code, published to the agent's Agent Store listing at start, and
// matched against messages that invoke one (w4.refs.ability).
import { AgentAbilities, abilityState, isPaid, type AgentAbility, type AgentInstallation, type MessageRefs } from "@w4/events";
import type { MessageContext } from "./context.js";
import type { Logger } from "./log.js";
import type { PlatformApi } from "./platform/api.js";

/** The whole answer to an ability, without the agent's usual handlers. Return false to hand it to them after all. */
export type AbilityHandler = (ctx: MessageContext) => unknown | Promise<unknown>;

export interface AbilityDefinition extends AgentAbility {
  /** Optional: answers it directly (no model), instead of the onMessage handlers. */
  run?: AbilityHandler;
}

/** The ability a message invoked: one of this agent's, and what was written after it. */
export interface InvokedAbility {
  name: string;
  description: string;
  hint?: string;
  /** The message without the "@Noa:shortlist" part. */
  text: string;
  run?: AbilityHandler;
  /** What it costs (none: free). */
  pricing?: AgentAbility["pricing"];
}

export class AbilityRegistry {
  private list: AbilityDefinition[] = [];

  add(def: AbilityDefinition): void {
    const next = [...this.list.filter((a) => a.name !== def.name), def];
    // Same rules as the listing: valid names, unique, at most 12.
    AgentAbilities.parse(next.map(publicPart));
    this.list = next;
  }

  get size(): number {
    return this.list.length;
  }

  get(name: string): AbilityDefinition | undefined {
    return this.list.find((a) => a.name === name);
  }

  /** What the listing shows: name, description, hint. */
  published(): AgentAbility[] {
    return this.list.map(publicPart);
  }
}

const publicPart = (a: AgentAbility): AgentAbility => ({ name: a.name, description: a.description, ...(a.hint ? { hint: a.hint } : {}), ...(a.pricing ? { pricing: a.pricing } : {}) });

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Pure: the message without its "@<agent name>:<ability>" part (the agent's name may have spaces). */
export function abilityText(body: string, name: string): string {
  const token = new RegExp(`@[^@\\n]{0,48}?:${escape(name)}(?![a-z0-9-])\\s*`);
  return body.replace(token, "").trim();
}

/** Pure: the ability this message invokes, if it's one of this agent's. */
export function invokedAbility(refs: MessageRefs | null, me: string, registry: AbilityRegistry, body: string): InvokedAbility | null {
  const ref = refs?.ability;
  if (!ref || ref.agent !== me) return null;
  const def = registry.get(ref.name);
  if (!def) return null;
  return {
    name: def.name,
    description: def.description,
    ...(def.hint ? { hint: def.hint } : {}),
    text: abilityText(body, def.name),
    ...(def.run ? { run: def.run } : {}),
    ...(def.pricing ? { pricing: def.pricing } : {}),
  };
}

const sameList = (a: AgentAbility[], b: AgentAbility[]) => JSON.stringify(a.map(publicPart)) === JSON.stringify(b.map(publicPart));

/** Puts the declared abilities in the agent's listing, if they differ from what's there. */
export async function publishAbilities(platform: PlatformApi, abilities: AgentAbility[], log: Logger): Promise<"published" | "unchanged" | "failed"> {
  try {
    const current = await platform.abilities();
    if (sameList(current.abilities, abilities)) return "unchanged";
    await platform.publishAbilities(abilities);
    log.info("abilities published", { abilities: abilities.map((a) => a.name) });
    return "published";
  } catch (err) {
    log.warn("couldn't publish abilities", { error: String((err as Error)?.message ?? err) });
    return "failed";
  }
}

/** Whether the person who invoked an ability may use it: on, switched off, or paid and not accepted yet. */
export type AbilityGate = { state: "on" } | { state: "off" } | { state: "needs_purchase"; priceLabel: string } | { state: "unknown" };

/**
 * Pure: the gate for an ability and the sender's install (null: they haven't added
 * the agent). Free abilities are on unless they switched them off; paid ones once
 * they accepted the price. `install` undefined: it couldn't be read.
 */
export function gateAbility(ability: Pick<InvokedAbility, "name" | "pricing">, install: AgentInstallation | null | undefined): AbilityGate {
  const paid = Boolean(ability.pricing && isPaid(ability.pricing));
  if (install === undefined) return paid ? { state: "unknown" } : { state: "on" };
  const s = abilityState(ability, install?.abilities?.[ability.name]);
  if (s.enabled) return { state: "on" };
  return s.needsPurchase ? { state: "needs_purchase", priceLabel: s.priceLabel } : { state: "off" };
}
