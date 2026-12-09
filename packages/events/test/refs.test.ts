import { describe, expect, it } from "vitest";
import { AgentAbilities, AgentManifest, AppRevision, AppUndo, MAX_ABILITIES, PublishAbilities, W4, abilityState, refsOf } from "../src/index.js";

const noa = "@agent-noa:w4.local";

describe("w4.refs", () => {
  it("reads apps and one ability", () => {
    const refs = refsOf({
      body: "@Noa:shortlist @Hotel shortlist more by the sea",
      [W4.REFS_KEY]: { apps: [{ eventId: "$app", title: "Hotel shortlist", agent: noa }], ability: { agent: noa, name: "shortlist" } },
    });
    expect(refs?.apps).toEqual([{ eventId: "$app", title: "Hotel shortlist", agent: noa }]);
    expect(refs?.ability).toEqual({ agent: noa, name: "shortlist" });
  });

  it("is null without refs, with empty refs, or with refs that don't parse", () => {
    expect(refsOf({ body: "hi" })).toBeNull();
    expect(refsOf({ [W4.REFS_KEY]: { apps: [] } })).toBeNull();
    expect(refsOf({ [W4.REFS_KEY]: { ability: { agent: noa, name: "Not A Name" } } })).toBeNull();
    expect(refsOf({ [W4.REFS_KEY]: "nope" })).toBeNull();
  });

  it("caps app refs", () => {
    const apps = Array.from({ length: 9 }, (_, i) => ({ eventId: `$a${i}`, title: "x", agent: noa }));
    expect(refsOf({ [W4.REFS_KEY]: { apps } })).toBeNull();
  });
});

describe("abilities", () => {
  const ability = (name: string) => ({ name, description: "Does a thing" });

  it("defaults to none on a manifest and keeps the ones given", () => {
    const base = { id: "noa", name: "Noa", tagline: "x", publisher: { name: "p" }, runtime: { type: "sdk" } };
    expect(AgentManifest.parse(base).abilities).toEqual([]);
    const m = AgentManifest.parse({ ...base, abilities: [{ name: "shortlist", description: "Shortlist 3–5 options", hint: "what, budget" }] });
    expect(m.abilities[0]).toEqual({ name: "shortlist", description: "Shortlist 3–5 options", hint: "what, budget" });
  });

  it("checks names, uniqueness and the limit", () => {
    expect(AgentAbilities.safeParse([ability("find-time"), ability("a1")]).success).toBe(true);
    for (const bad of ["Shortlist", "1st", "-x", "has space", "a".repeat(25), ""]) expect(AgentAbilities.safeParse([ability(bad)]).success).toBe(false);
    expect(AgentAbilities.safeParse([ability("vote"), ability("vote")]).success).toBe(false);
    const many = Array.from({ length: MAX_ABILITIES + 1 }, (_, i) => ability(`a${i}`));
    expect(PublishAbilities.safeParse({ abilities: many }).success).toBe(false);
  });

  it("needs a description", () => {
    expect(AgentAbilities.safeParse([{ name: "vote", description: "  " }]).success).toBe(false);
  });
});

describe("revisions and undo", () => {
  it("parses a revision with its defaults", () => {
    expect(AppRevision.parse({ n: 2, from: 1, by: "@ben:w4.local" })).toEqual({ n: 2, from: 1, by: "@ben:w4.local", note: "" });
    expect(AppRevision.safeParse({ n: 0 }).success).toBe(false);
  });

  it("parses an undo request", () => {
    expect(AppUndo.safeParse({ appEventId: "$app", agent: noa, revision: 3, requestId: "r1" }).success).toBe(true);
    expect(AppUndo.safeParse({ appEventId: "$app", agent: noa, revision: 0, requestId: "r1" }).success).toBe(false);
  });
});

describe("hosted abilities", () => {
  const hosted = (abilities?: unknown) =>
    AgentManifest.safeParse({ id: "scout", name: "Scout", tagline: "x", publisher: { name: "p" }, runtime: { type: "hosted", systemPrompt: "You are Scout.", ...(abilities !== undefined ? { abilities } : {}) } });

  it("default to no per-ability settings", () => {
    const m = hosted();
    expect(m.success && m.data.runtime.type === "hosted" && m.data.runtime.abilities).toEqual({});
  });

  it("take instructions, a history length and a model per ability", () => {
    const m = hosted({ shortlist: { instructions: "3–5 options, your pick first.", history: 5, model: "anthropic:claude-sonnet-5-5" } });
    expect(m.success && m.data.runtime.type === "hosted" && m.data.runtime.abilities.shortlist).toEqual({ instructions: "3–5 options, your pick first.", history: 5, model: "anthropic:claude-sonnet-5-5" });
    expect(hosted({ shortlist: { history: 500 } }).success).toBe(false);
  });
});

describe("ability prices and choices", () => {
  const free = { name: "shortlist", description: "Shortlist" };
  const perUse = { name: "deep", description: "Deep research", pricing: { type: "usage", amount: 50, unit: "use" } };

  it("takes the agent price types, with an amount for paid ones", () => {
    expect(AgentAbilities.safeParse([free, perUse]).success).toBe(true);
    expect(AgentAbilities.safeParse([{ ...perUse, pricing: { type: "usage" } }]).success).toBe(false);
    expect(AgentAbilities.safeParse([{ ...perUse, pricing: { type: "sample" } }]).success).toBe(false);
    expect(AgentAbilities.safeParse([{ ...perUse, pricing: { type: "subscription", amount: 200, period: "month" } }]).success).toBe(true);
  });

  it("are free and on by default; paid ones wait for their price to be accepted", () => {
    const [f, p] = AgentAbilities.parse([free, perUse]);
    expect(abilityState(f!, undefined)).toEqual({ enabled: true, paid: false, needsPurchase: false, priceLabel: "Free" });
    expect(abilityState(f!, { enabled: false, plan: null, uses: 0 }).enabled).toBe(false);
    expect(abilityState(p!, undefined)).toEqual({ enabled: false, paid: true, needsPurchase: true, priceLabel: "$0.50 per use" });
    const plan = { type: "usage" as const, amount: 50, currency: "USD", unit: "use", label: "$0.50 per use", provider: "simulated", reference: "sim_1", acceptedAt: "2026-12-09T00:00:00Z", trialEndsAt: null, renewsAt: null };
    expect(abilityState(p!, { enabled: true, plan, uses: 3 })).toMatchObject({ enabled: true, needsPurchase: false });
    expect(abilityState(p!, { enabled: false, plan, uses: 3 })).toMatchObject({ enabled: false, needsPurchase: false });
  });
});
