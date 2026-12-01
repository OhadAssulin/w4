import { describe, expect, it } from "vitest";
import type { Mandate, Spend } from "@w4/events";
import { checkSpend, toMoney } from "../src/mandates/rules.js";
import { mergeMandates } from "../src/mandates/ledger.js";

const NOW = Date.UTC(2026, 11, 15);
const mandate = (over: Partial<Mandate> = {}): Mandate => ({
  mandateId: "m1",
  agent: "@agent-quantum-analyst:w4.local",
  owner: "@ohad:w4.local",
  title: "Content budget",
  limit: { amount: 2000, currency: "USD" },
  period: "month",
  rules: ["No new subscriptions"],
  perPurchaseLimit: { amount: 500, currency: "USD" },
  status: "active",
  createdAt: Date.UTC(2026, 10, 1),
  ...over,
});
const spend = (amount: number, createdAt = NOW - 1000): Spend => ({
  spendId: `s${amount}`,
  mandateId: "m1",
  agent: "@agent-quantum-analyst:w4.local",
  amount: { amount, currency: "USD" },
  description: "x",
  status: "simulated",
  createdAt,
});

describe("checkSpend", () => {
  it("allows spends within the remaining budget", () => {
    expect(checkSpend(mandate(), [spend(720)], toMoney(400), { now: NOW })).toEqual({ ok: true, remaining: 880 });
  });
  it("requires a mandate", () => {
    expect(checkSpend(undefined, [], toMoney(100))).toMatchObject({ ok: false, code: "no-mandate" });
  });
  it("requires the mandate to be active", () => {
    expect(checkSpend(mandate({ status: "proposed" }), [], toMoney(100), { now: NOW })).toMatchObject({ ok: false, code: "inactive" });
    expect(checkSpend(mandate({ status: "revoked" }), [], toMoney(100), { now: NOW })).toMatchObject({ ok: false, code: "inactive" });
  });
  it("rejects spends over the remaining budget", () => {
    expect(checkSpend(mandate(), [spend(1800)], toMoney(300), { now: NOW })).toMatchObject({ ok: false, code: "over-budget", remaining: 200 });
  });
  it("only counts spends in the current period", () => {
    const lastMonth = spend(1900, Date.UTC(2026, 10, 20));
    expect(checkSpend(mandate(), [lastMonth], toMoney(400), { now: NOW })).toMatchObject({ ok: true });
  });
  it("asks for approval above the per-purchase limit", () => {
    expect(checkSpend(mandate(), [], toMoney(600), { now: NOW })).toMatchObject({ ok: false, code: "needs-approval" });
    expect(checkSpend(mandate(), [], toMoney(600), { now: NOW, approved: true })).toMatchObject({ ok: true });
  });
  it("rejects currency mismatches", () => {
    expect(checkSpend(mandate(), [], { amount: 100, currency: "EUR" }, { now: NOW })).toMatchObject({ ok: false, code: "currency" });
  });
});

describe("toMoney", () => {
  it("takes integer minor units", () => {
    expect(toMoney(1299)).toEqual({ amount: 1299, currency: "USD" });
    expect(() => toMoney(12.5)).toThrow();
  });
});

describe("mergeMandates", () => {
  it("lets room state win unless the local copy is further along", () => {
    const merged = mergeMandates([mandate({ status: "proposed" })], [mandate({ status: "active" })]);
    expect(merged[0]!.status).toBe("active");
    expect(mergeMandates([mandate({ status: "revoked" })], [mandate({ status: "active" })])[0]!.status).toBe("revoked");
  });
});
