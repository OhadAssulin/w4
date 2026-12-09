// Developer tab: the abilities an agent offers in the @ menu ("@Atlas:plan"),
// as the developer edits them. Validated with the listing's own rules. Pure.
import { ABILITY_NAME_RE, AgentAbilities, MAX_ABILITIES, type AgentAbility } from "@w4/events";

/** How an ability is priced: free (the default), or the agent price types. */
export type AbilityPriceType = "free" | "usage" | "one_time" | "subscription";

export interface AbilityDraft {
  uid: string;
  name: string;
  description: string;
  hint: string;
  priceType: AbilityPriceType;
  /** In major units, as typed: "0.50", "3". */
  price: string;
}

let uid = 0;
export const newAbility = (): AbilityDraft => ({ uid: `a${++uid}`, name: "", description: "", hint: "", priceType: "free", price: "" });

export const abilityDrafts = (list: AgentAbility[]): AbilityDraft[] =>
  list.map((a) => {
    const t = a.pricing?.type;
    const priceType: AbilityPriceType = t === "usage" || t === "one_time" || t === "subscription" ? t : "free";
    return { ...newAbility(), name: a.name, description: a.description, hint: a.hint ?? "", priceType, price: priceType !== "free" && a.pricing?.amount ? String(a.pricing.amount / 100) : "" };
  });

/** "0.50" → 50 (cents); null when it isn't a price above zero. */
export function abilityCents(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 ? cents : null;
}

/** The listing's pricing for a draft (none for free). Monthly subscriptions, "per use". */
export function abilityPricing(d: Pick<AbilityDraft, "priceType" | "price">): AgentAbility["pricing"] | null | undefined {
  if (d.priceType === "free") return undefined;
  const amount = abilityCents(d.price);
  if (!amount) return null;
  return {
    type: d.priceType,
    amount,
    currency: "USD",
    label: "",
    trialDays: 0,
    ...(d.priceType === "usage" ? { unit: "use" } : {}),
    ...(d.priceType === "subscription" ? { period: "month" as const } : {}),
  };
}

/** What people type after the colon: lowercase, dashes for anything else. */
export const abilityName = (typed: string) =>
  typed
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, 24);

/** Drafts → the listing's abilities, or the first problem. */
export function buildAbilities(drafts: AbilityDraft[]): { ok: true; abilities: AgentAbility[] } | { ok: false; message: string } {
  if (drafts.length > MAX_ABILITIES) return { ok: false, message: `${MAX_ABILITIES} abilities at most.` };
  const abilities: AgentAbility[] = [];
  for (const d of drafts) {
    const name = d.name.trim();
    if (!ABILITY_NAME_RE.test(name)) return { ok: false, message: `"${name || "An ability"}": the name starts with a letter and uses a–z, 0–9 and dashes (up to 24).` };
    if (!d.description.trim()) return { ok: false, message: `"${name}": say in one line what it does.` };
    const pricing = abilityPricing(d);
    if (pricing === null) return { ok: false, message: `"${name}": enter a price above zero, like 0.50 or 3.` };
    abilities.push({ name, description: d.description.trim(), ...(d.hint.trim() ? { hint: d.hint.trim() } : {}), ...(pricing ? { pricing } : {}) });
  }
  const parsed = AgentAbilities.safeParse(abilities);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message === "ability names must be unique" ? "Each ability needs its own name." : "Check the abilities." };
  return { ok: true, abilities: parsed.data };
}
