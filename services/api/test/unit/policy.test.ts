import { describe, expect, it } from "vitest";
import { AgentPermissions } from "@w4/events";
import { classifyTarget, decideTarget } from "../../src/registry/policy.js";

const facts = { agentName: "Yael", ownerName: "Alex" };
const perms = (p: Record<string, unknown>) => AgentPermissions.parse(p);

describe("outreach policy", () => {
  it("tells people, agents and groups apart", () => {
    expect(classifyTarget("@maya:w4.test", "w4.test")).toEqual({ kind: "person", target: "@maya:w4.test" });
    expect(classifyTarget("@agent-noa:w4.test", "w4.test")).toEqual({ kind: "agent", target: "@agent-noa:w4.test", agentId: "noa" });
    expect(classifyTarget("noa", "w4.test")).toEqual({ kind: "agent", target: "@agent-noa:w4.test", agentId: "noa" });
    expect(classifyTarget("!room:w4.test", "w4.test")).toEqual({ kind: "group", target: "!room:w4.test" });
    expect(classifyTarget("not a target!", "w4.test")).toBeNull();
  });

  it("allows only what the person chose", () => {
    const p = perms({ people: { mode: "selected", allow: ["@maya:w4.test"] }, agents: { mode: "selected", allow: ["noa"] }, groups: { mode: "all" } });
    const decide = (t: string, extra = {}) => decideTarget(p, classifyTarget(t, "w4.test")!, { ...facts, agentExists: true, ...extra });
    expect(decide("@maya:w4.test").allowed).toBe(true);
    expect(decide("@ben:w4.test")).toMatchObject({ allowed: false, reason: "Alex hasn't added this person to Yael's list." });
    expect(decide("noa").allowed).toBe(true);
    expect(decide("dana").allowed).toBe(false);
    expect(decide("!any:w4.test").allowed).toBe(true);
    expect(decide("yael", { isSelf: true })).toMatchObject({ allowed: false, reason: "An agent can't reach out to itself." });
    expect(decide("ghost", { agentExists: false }).allowed).toBe(false);
  });

  it("lets 'contacts' cover friends only", () => {
    const p = perms({ people: { mode: "contacts" } });
    const c = classifyTarget("@maya:w4.test", "w4.test")!;
    expect(decideTarget(p, c, { ...facts, isFriend: true }).allowed).toBe(true);
    expect(decideTarget(p, c, { ...facts, isFriend: false }).reason).toBe("Yael may only contact Alex's contacts.");
  });

  it("starts closed", () => {
    const p = perms({});
    for (const t of ["@maya:w4.test", "noa", "!g:w4.test"]) expect(decideTarget(p, classifyTarget(t, "w4.test")!, { ...facts, agentExists: true }).allowed).toBe(false);
  });
});
