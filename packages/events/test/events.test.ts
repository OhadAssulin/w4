import { describe, expect, it } from "vitest";
import {
  AgentManifest,
  AppMessage,
  Mandate,
  agentFromStateKey,
  agentIdFromMxid,
  agentLocalpart,
  agentStateKey,
  formatMoney,
  isAgentMxid,
  remainingBudget,
  type Spend,
} from "../src/index.js";

const mandate = Mandate.parse({
  mandateId: "m1",
  agent: "@agent-scout:w4.local",
  owner: "@maya:w4.local",
  title: "Quantum Weekly sources",
  limit: { amount: 2000, currency: "USD" },
  period: "month",
  status: "active",
  createdAt: Date.UTC(2026, 8, 1),
});

const spend = (amount: number, createdAt: number, status: Spend["status"] = "simulated"): Spend => ({
  spendId: `s${amount}${createdAt}`,
  mandateId: "m1",
  agent: mandate.agent,
  amount: { amount, currency: "USD" },
  description: "source",
  status,
  createdAt,
});

describe("mandates", () => {
  const now = Date.UTC(2026, 8, 12);
  it("subtracts this period's spends from the limit", () => {
    const spends = [spend(400, Date.UTC(2026, 8, 3)), spend(320, Date.UTC(2026, 8, 10))];
    expect(remainingBudget(mandate, spends, now)).toBe(1280);
  });
  it("ignores refunded spends and spends from earlier periods", () => {
    const spends = [spend(500, Date.UTC(2026, 7, 28)), spend(300, Date.UTC(2026, 8, 5), "refunded"), spend(100, Date.UTC(2026, 8, 6))];
    expect(remainingBudget(mandate, spends, now)).toBe(1900);
  });
  it("never goes below zero", () => {
    expect(remainingBudget(mandate, [spend(5000, Date.UTC(2026, 8, 2))], now)).toBe(0);
  });
  it("formats minor units as currency", () => {
    expect(formatMoney({ amount: 1280, currency: "USD" })).toBe("$12.80");
  });
});

describe("agent identities", () => {
  it("maps ids to Matrix users and back", () => {
    expect(agentLocalpart("scout")).toBe("agent-scout");
    expect(isAgentMxid("@agent-scout:w4.local")).toBe(true);
    expect(isAgentMxid("@maya:w4.local")).toBe(false);
    expect(agentIdFromMxid("@agent-quantum-analyst:w4.local")).toBe("quantum-analyst");
    expect(agentIdFromMxid("@maya:w4.local")).toBeNull();
  });
  it("round-trips per-agent state keys in both forms", () => {
    expect(agentStateKey("@agent-scout:w4.local")).toBe("agent-scout:w4.local");
    expect(agentFromStateKey("agent-scout:w4.local")).toBe("@agent-scout:w4.local");
    expect(agentFromStateKey("@agent-scout:w4.local")).toBe("@agent-scout:w4.local");
  });
});

describe("schemas", () => {
  it("accepts a minimal app card and fills defaults", () => {
    const msg = AppMessage.parse({
      msgtype: "w4.app",
      body: "Guitar Studio",
      "w4.app": { instanceId: "a1", title: "Guitar Studio", resource: { uri: "ui://w4/shortlist", html: "<p>hi</p>" } },
    });
    expect(msg["w4.app"]).toMatchObject({ icon: "layout-grid", displayMode: "panel", toolInput: {} });
    expect(msg["w4.app"].resource.mimeType).toBe("text/html;profile=mcp-app");
  });
  it("validates agent manifests", () => {
    const ok = AgentManifest.safeParse({ id: "trip-buddy", name: "Trip Buddy", tagline: "Plans trips", publisher: { name: "Me" }, runtime: { type: "webhook", url: "https://example.com/hook" } });
    expect(ok.success).toBe(true);
    const bad = AgentManifest.safeParse({ id: "Bad Id", name: "x", tagline: "y", publisher: { name: "Me" }, runtime: { type: "sdk" } });
    expect(bad.success).toBe(false);
  });
});
