// Developer tab: the abilities an agent offers in the @ menu ("@Atlas:plan"),
// as the developer edits them. Validated with the listing's own rules. Pure.
import { ABILITY_NAME_RE, AgentAbilities, MAX_ABILITIES, type AgentAbility } from "@w4/events";

export interface AbilityDraft {
  uid: string;
  name: string;
  description: string;
  hint: string;
}

let uid = 0;
export const newAbility = (): AbilityDraft => ({ uid: `a${++uid}`, name: "", description: "", hint: "" });

export const abilityDrafts = (list: AgentAbility[]): AbilityDraft[] => list.map((a) => ({ ...newAbility(), name: a.name, description: a.description, hint: a.hint ?? "" }));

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
    abilities.push({ name, description: d.description.trim(), ...(d.hint.trim() ? { hint: d.hint.trim() } : {}) });
  }
  const parsed = AgentAbilities.safeParse(abilities);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message === "ability names must be unique" ? "Each ability needs its own name." : "Check the abilities." };
  return { ok: true, abilities: parsed.data };
}
