import { describe, expect, it } from "vitest";
import { W4 } from "@w4/events";
import { AbilityRegistry, abilityText, invokedAbility } from "../src/abilities.js";

const noa = "@agent-noa:w4.local";

describe("abilityText", () => {
  it("drops the @name:ability token, whatever the agent is called", () => {
    expect(abilityText("@Noa:shortlist quiet hotels in Nice", "shortlist")).toBe("quiet hotels in Nice");
    expect(abilityText("hey @Travel Agent:shortlist  hotels by the sea", "shortlist")).toBe("hey hotels by the sea");
    expect(abilityText("@Noa:shortlist", "shortlist")).toBe("");
  });

  it("doesn't cut a longer ability name or other text", () => {
    expect(abilityText("@Noa:shortlists x", "shortlist")).toBe("@Noa:shortlists x");
    expect(abilityText("ratio 3:shortlist", "shortlist")).toBe("ratio 3:shortlist");
  });
});

describe("invokedAbility", () => {
  const registry = new AbilityRegistry();
  const run = () => undefined;
  registry.add({ name: "shortlist", description: "Shortlist 3–5 options", hint: "what, budget" });
  registry.add({ name: "dashboard", description: "The dashboard", run });

  const refs = (agent: string, name: string) => ({ apps: [], ability: { agent, name } });

  it("finds my declared ability with the text after it", () => {
    expect(invokedAbility(refs(noa, "shortlist"), noa, registry, "@Noa:shortlist Nice under €300")).toEqual({
      name: "shortlist",
      description: "Shortlist 3–5 options",
      hint: "what, budget",
      text: "Nice under €300",
    });
    expect(invokedAbility(refs(noa, "dashboard"), noa, registry, "@Noa:dashboard")?.run).toBe(run);
  });

  it("ignores other agents' abilities, names I don't have, and messages without one", () => {
    expect(invokedAbility(refs("@agent-yael:w4.local", "shortlist"), noa, registry, "@Yael:shortlist")).toBeNull();
    expect(invokedAbility(refs(noa, "vote"), noa, registry, "@Noa:vote")).toBeNull();
    expect(invokedAbility(null, noa, registry, "hi")).toBeNull();
  });

  it("keeps the listing's rules", () => {
    const r = new AbilityRegistry();
    expect(() => r.add({ name: "Bad Name", description: "x" })).toThrow();
    for (let i = 0; i < 12; i++) r.add({ name: `a${i}`, description: "x" });
    expect(() => r.add({ name: "one-more", description: "x" })).toThrow();
    // Declaring a name again replaces it.
    r.add({ name: "a0", description: "again" });
    expect(r.get("a0")?.description).toBe("again");
    expect(r.published().find((a) => a.name === "a0")).toEqual({ name: "a0", description: "again" });
  });
});

it("refs key is w4.refs", () => {
  expect(W4.REFS_KEY).toBe("w4.refs");
});
