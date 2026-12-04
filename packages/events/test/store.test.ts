import { describe, expect, it } from "vitest";
import {
  AgentManifest,
  AgentPermissions,
  applySettings,
  ConfigField,
  configFieldsProblem,
  defaultSettings,
  isPaid,
  Pricing,
  priceLabel,
  priceTerms,
} from "../src/index.js";

const field = (f: Record<string, unknown>) => ConfigField.parse(f);

describe("pricing", () => {
  it("labels prices from their parts", () => {
    expect(priceLabel(Pricing.parse({ type: "subscription", amount: 800, period: "month" }))).toBe("$8/month");
    expect(priceLabel(Pricing.parse({ type: "subscription", amount: 4999, period: "year" }))).toBe("$49.99/year");
    expect(priceLabel(Pricing.parse({ type: "one_time", amount: 1200 }))).toBe("$12");
    expect(priceLabel(Pricing.parse({ type: "usage", amount: 50, unit: "report" }))).toBe("$0.50 per report");
    expect(priceLabel(Pricing.parse({ type: "free" }))).toBe("Free");
    expect(priceLabel(Pricing.parse({ type: "sample" }))).toBe("Free sample");
  });

  it("only treats priced plans as paid", () => {
    expect(isPaid(Pricing.parse({ type: "subscription", amount: 800 }))).toBe(true);
    expect(isPaid(Pricing.parse({ type: "subscription", label: "$8/month" }))).toBe(false);
    expect(isPaid(Pricing.parse({ type: "sample", amount: 800 }))).toBe(false);
  });

  it("explains trials in plain words", () => {
    expect(priceTerms(Pricing.parse({ type: "subscription", amount: 800, period: "month", trialDays: 7 }))).toBe(
      "Free for 7 days, then $8/month. Cancel anytime.",
    );
  });

  it("keeps old listings readable", () => {
    const m = AgentManifest.parse({ id: "old", name: "Old", tagline: "x", publisher: { name: "p" }, runtime: { type: "sdk" }, pricing: { type: "subscription", label: "$8/month" } });
    expect(m.pricing).toMatchObject({ type: "subscription", label: "$8/month", currency: "USD", trialDays: 0 });
    expect(m.screenshots).toEqual([]);
    expect(m.config).toEqual([]);
  });
});

describe("settings", () => {
  const fields = [
    field({ key: "city", label: "Home city", required: true }),
    field({ key: "budget", label: "Budget", type: "number", min: 0, max: 1000, default: 100 }),
    field({ key: "style", label: "Style", type: "select", options: ["frugal", "balanced"], default: "balanced" }),
    field({ key: "api_key", label: "API key", type: "secret", required: true }),
    field({ key: "metric", label: "Metric units", type: "boolean" }),
  ];

  it("validates, trims and drops unknown keys", () => {
    const res = applySettings(fields, {}, { city: "  Lisbon ", budget: 200, style: "frugal", api_key: "k", metric: true, junk: "x" });
    expect(res).toEqual({ ok: true, values: { city: "Lisbon", budget: 200, style: "frugal", api_key: "k", metric: true } });
  });

  it("reports every problem by key", () => {
    const res = applySettings(fields, {}, { budget: 5000, style: "lavish" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(Object.keys(res.errors).sort()).toEqual(["api_key", "budget", "city", "style"]);
  });

  it("keeps a stored secret when the patch leaves it out, and clears with null", () => {
    expect(applySettings(fields, { city: "Rome" }, {}, ["api_key"]).ok).toBe(true);
    expect(applySettings(fields, { city: "Rome" }, { api_key: null }, ["api_key"]).ok).toBe(false);
    const cleared = applySettings(fields, { city: "Rome", budget: 3 }, { budget: null }, ["api_key"]);
    expect(cleared).toEqual({ ok: true, values: { city: "Rome" } });
  });

  it("fills defaults, never for secrets", () => {
    expect(defaultSettings(fields)).toEqual({ budget: 100, style: "balanced" });
  });

  it("catches developer mistakes in the field list", () => {
    expect(configFieldsProblem([field({ key: "a", label: "A" }), field({ key: "a", label: "B" })])).toMatch(/Two settings/);
    expect(configFieldsProblem([field({ key: "s", label: "S", type: "select", options: ["one"] })])).toMatch(/two choices/);
    expect(configFieldsProblem([field({ key: "n", label: "N", type: "number", default: 5, max: 2 })])).toMatch(/default/);
    expect(configFieldsProblem(fields)).toBeNull();
  });
});

describe("permissions", () => {
  it("defaults to: only the conversations you add it to", () => {
    expect(AgentPermissions.parse({})).toEqual({
      people: { mode: "none", allow: [] },
      groups: { mode: "none", allow: [] },
      agents: { mode: "none", allow: [] },
    });
  });
});

describe("profiles", () => {
  it("start as Personal, Work and Community, with Personal always first", async () => {
    const { profilesOf, DEFAULT_PROFILES } = await import("../src/index.js");
    expect(profilesOf({}).map((p) => p.id)).toEqual(["personal", "work", "community"]);
    const mine = [{ id: "side", name: "Side project", color: "#123456" }, DEFAULT_PROFILES[0]!];
    expect(profilesOf({ profiles: mine }).map((p) => p.id)).toEqual(["personal", "side"]);
  });

  it("put a room in Personal when its profile is gone", async () => {
    const { profileOfRoom } = await import("../src/index.js");
    const sidebar = { profiles: [{ id: "personal", name: "Personal", color: "#000000" }, { id: "side", name: "Side", color: "#000000" }], workspaces: { "!a": "side", "!b": "work" } };
    expect(profileOfRoom(sidebar, "!a")).toBe("side");
    expect(profileOfRoom(sidebar, "!b")).toBe("personal");
    expect(profileOfRoom(sidebar, "!c")).toBe("personal");
  });

  it("parse old sidebars (fixed workspaces) unchanged", async () => {
    const { Sidebar } = await import("../src/index.js");
    expect(Sidebar.parse({ workspaces: { "!a": "work" } })).toMatchObject({ workspaces: { "!a": "work" }, pinned: [] });
  });
});
