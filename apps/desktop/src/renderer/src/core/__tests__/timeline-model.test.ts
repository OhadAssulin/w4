import type { AppCard, Mandate } from "@w4/events";
import { describe, expect, it } from "vitest";
import { budgetFor, buildRows, latestSuggestions, reduceAppStates } from "../timeline-model";
import type { AppItem } from "../types";
import { msg } from "./fixtures";

const T = Date.UTC(2026, 11, 1, 10, 24);

function app(patch: Partial<AppItem>): AppItem {
  const card: AppCard = { instanceId: "i1", title: "Guitar Studio", summary: "3 guitars", icon: "guitar", resource: { uri: "ui://g", mimeType: "text/html;profile=mcp-app", html: "<p>x</p>" }, toolInput: {}, displayMode: "panel" };
  return { ...msg({}), kind: "app", card, reactions: [], suggestions: [], ...patch } as AppItem;
}

describe("buildRows", () => {
  it("adds a day separator and groups consecutive messages by sender", () => {
    const items = [
      msg({ senderId: "@me", isMine: true, ts: T }),
      msg({ senderId: "@maya", ts: T + 1000 }),
      msg({ senderId: "@maya", ts: T + 2000 }),
      app({ senderId: "@maya", ts: T + 3000 }),
      msg({ senderId: "@maya", ts: T + 10 * 60_000 }),
    ];
    const rows = buildRows(items, T + 3600_000);
    expect(rows[0]).toMatchObject({ type: "day", label: "Today" });
    const headers = rows.filter((r) => r.type === "item").map((r) => (r.type === "item" ? r.showHeader : null));
    expect(headers).toEqual([true, true, false, true, true]);
  });
  it("starts a new day group with a header", () => {
    const rows = buildRows([msg({ ts: T - 86_400_000 }), msg({ ts: T })], T);
    expect(rows.filter((r) => r.type === "day").map((r) => (r.type === "day" ? r.label : ""))).toEqual(["Yesterday", "Today"]);
  });
});

describe("latestSuggestions", () => {
  it("returns chips from the latest agent message", () => {
    const items = [msg({ isAgent: true, senderId: "@agent-scout:w4.local", suggestions: [{ label: "Ask Maya's opinion" }] }), app({ isAgent: true })];
    expect(latestSuggestions(items)?.suggestions[0]?.label).toBe("Ask Maya's opinion");
  });
  it("hides chips once a person has replied", () => {
    const items = [msg({ isAgent: true, suggestions: [{ label: "x" }] }), msg({ isMine: true })];
    expect(latestSuggestions(items)).toBeNull();
  });
});

describe("reduceAppStates", () => {
  it("keeps the highest version per app and ignores stale updates", () => {
    const r = (v: number) => ({ content: [], structuredContent: { version: v } });
    const states = reduceAppStates(
      [
        { appEventId: "$a", version: 2, result: r(2) },
        { appEventId: "$a", version: 1, result: r(1) },
        { appEventId: "$b", version: 5, result: r(5) },
      ],
      { $a: { version: 0, result: r(0) } },
    );
    expect(states.$a?.version).toBe(2);
    expect(states.$b?.version).toBe(5);
  });
});

describe("budgetFor", () => {
  it("computes the $12.80 remaining · $7.20 of $20 meter", () => {
    const now = Date.UTC(2026, 8, 12);
    const mandate: Mandate = { mandateId: "m1", agent: "@agent-scout:w4.local", owner: "@me", title: "Monthly content budget", limit: { amount: 2000, currency: "USD" }, period: "month", rules: [], status: "active", createdAt: Date.UTC(2026, 8, 1) };
    const spend = (amount: number, createdAt: number) => ({ spendId: `s${amount}`, mandateId: "m1", agent: mandate.agent, amount: { amount, currency: "USD" }, description: "x", status: "simulated" as const, createdAt });
    const b = budgetFor(mandate, [spend(400, now - 1000), spend(320, now - 2000), spend(999, Date.UTC(2026, 7, 20))], now);
    expect(b).toMatchObject({ limit: 2000, used: 720, remaining: 1280 });
    expect(b.fraction).toBeCloseTo(0.36);
  });
});
