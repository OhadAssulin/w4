import { AgentManifest, AgentRecord, type MyInstall } from "@w4/events";
import { describe, expect, it } from "vitest";
import { agentRooms, counterparts, startedForMe } from "../perspective";
import { summarize } from "../room-model";
import { buildManifest, EMPTY_FORM, formFromAgent, newField, toCents } from "../../screens/store/developer-form";
import { addLabel, planLine } from "../../screens/store/pricing";
import { snapshot } from "./fixtures";

const SIDEBAR = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const agent = "@agent-yael:w4.test";
const member = (userId: string, name: string, isAgent = false) => ({ userId, name, avatarUrl: null, isAgent, membership: "join" as const, powerLevel: 0 });
const room = (roomId: string, members: ReturnType<typeof member>[], extra = {}) =>
  summarize(snapshot({ roomId, name: roomId, members, ...extra }), SIDEBAR, (id) => id.startsWith("@agent-"));

describe("an agent's conversations", () => {
  const dm = room("dm", [member(agent, "Yael", true)], { lastEvent: null, createdTs: 10 });
  const delegated = room("out", [member(agent, "Yael", true), member("@maya:w4.test", "Maya")], {
    createdTs: 20,
    delegation: { agent, onBehalfOf: "@alex:w4.test" },
  });
  const other = room("other", [member("@maya:w4.test", "Maya")], { createdTs: 30 });

  it("are the rooms it's in, newest first", () => {
    expect(agentRooms([dm, delegated, other], agent).map((r) => r.roomId)).toEqual(["out", "dm"]);
  });

  it("know which ones it started for you, and who it talks to there", () => {
    expect(startedForMe(delegated, agent, "@alex:w4.test")).toBe(true);
    expect(startedForMe(delegated, agent, "@maya:w4.test")).toBe(false);
    expect(counterparts(delegated, agent, "Alex")).toBe("Alex, Maya");
  });
});

describe("the developer form", () => {
  const base = { ...EMPTY_FORM, name: "Atlas", id: "atlas", tagline: "Plans trips" };

  it("builds a paid listing with settings", () => {
    const built = buildManifest(
      { ...base, pricingType: "subscription", price: "8", trialDays: "7", config: [{ ...newField(), label: "Home city", key: "home_city", required: true }, { ...newField(), label: "Style", type: "select", options: "Frugal, Fancy" }] },
      "Acme",
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.manifest.pricing).toMatchObject({ type: "subscription", amount: 800, period: "month", trialDays: 7 });
    expect(built.manifest.config.map((f) => [f.key, f.type, f.options])).toEqual([
      ["home_city", "text", []],
      ["style", "select", ["Frugal", "Fancy"]],
    ]);
  });

  it("explains what's missing", () => {
    expect(buildManifest({ ...base, pricingType: "one_time", price: "" }, "Acme")).toMatchObject({ ok: false, field: "price" });
    expect(buildManifest({ ...base, config: [{ ...newField(), label: "Style", type: "select", options: "Only" }] }, "Acme")).toMatchObject({ ok: false, field: "config" });
    expect(toCents("4.50")).toBe(450);
    expect(toCents("4.505")).toBeNull();
  });

  it("round-trips a published agent for editing", () => {
    const built = buildManifest({ ...base, pricingType: "usage", price: "1.5", unit: "report", screenshots: [{ url: "mxc://w4/x", caption: "A report", kind: "app" }] }, "Acme");
    if (!built.ok) throw new Error(built.message);
    const record = AgentRecord.parse({ ...AgentManifest.parse(built.manifest), mxid: "@agent-atlas:w4", ownerId: null, firstParty: false, createdAt: "" });
    const form = formFromAgent(record);
    expect(form).toMatchObject({ editing: "atlas", pricingType: "usage", price: "1.5", unit: "report", screenshots: [{ url: "mxc://w4/x" }] });
  });
});

describe("prices and plans", () => {
  const listing = (pricing: Record<string, unknown>) => AgentRecord.parse({ ...AgentManifest.parse({ id: "dana", name: "Dana", tagline: "x", publisher: { name: "p" }, runtime: { type: "sdk" }, pricing }), mxid: "@agent-dana:w4", ownerId: "@dev:w4", firstParty: false, createdAt: "" });

  it("label the button by price", () => {
    expect(addLabel(listing({ type: "free" }))).toBe("Add — Free");
    expect(addLabel(listing({ type: "subscription", amount: 800, trialDays: 7 }))).toBe("Start free trial");
    expect(addLabel(listing({ type: "subscription", amount: 800 }))).toBe("Subscribe · $8/month");
    expect(addLabel(listing({ type: "one_time", amount: 1200 }))).toBe("Buy · $12");
  });

  it("describe your plan", () => {
    const dana = listing({ type: "subscription", amount: 800, trialDays: 7 });
    const trial: MyInstall = {
      agentId: "dana",
      persona: {},
      status: "trial",
      plan: { type: "subscription", amount: 800, currency: "USD", period: "month", label: "$8/month", provider: "simulated", reference: "sim", acceptedAt: "2026-12-04T00:00:00Z", trialEndsAt: "2026-12-11T12:00:00Z", renewsAt: "2027-01-11T12:00:00Z" },
      settings: {},
      secretsSet: [],
      permissions: { people: { mode: "none", allow: [] }, groups: { mode: "none", allow: [] }, agents: { mode: "none", allow: [] } },
      abilities: {},
      installedAt: "",
      updatedAt: "",
    };
    expect(planLine(trial, dana, "@alex:w4")).toMatch(/^Free trial until Dec 1[01], then \$8\/month$/);
    expect(planLine(undefined, dana, "@dev:w4")).toBe("Yours — free while you build it");
    expect(planLine(undefined, listing({ type: "free" }), null)).toBe("Free");
  });
});
