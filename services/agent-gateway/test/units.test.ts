import { describe, expect, it } from "vitest";
import { partialJsonString } from "../src/runtime/reply-stream.js";
import { routeTurn } from "../src/runtime/router.js";
import { renderTurnContext } from "../src/runtime/context.js";
import { findCommonTime } from "../src/capabilities/builtin/calendar-planner.js";
import { priceHistory } from "../src/capabilities/builtin/price-history.js";
import { sampleQuote } from "../src/capabilities/builtin/markets.js";
import { uiResourceUriOf } from "../src/capabilities/mcp.js";
import { mintDevJwt } from "../src/registry/dev.js";
import { manifestHash } from "../src/supervisor.js";
import { parseModel } from "../src/llm/index.js";
import { isFinalStep } from "../src/runtime/turn.js";
import { createHmac } from "node:crypto";
import { msg, scoutRecord } from "./fakes.js";

describe("partialJsonString", () => {
  it("decodes a string field from incomplete JSON", () => {
    expect(partialJsonString('{"text": "Hello \\"wor', "text")).toBe('Hello "wor');
    expect(partialJsonString('{"text": "a\\nb\\u00e9", "sugg', "text")).toBe("a\nbé");
    expect(partialJsonString('{"text": "ends with escape \\', "text")).toBe("ends with escape ");
    expect(partialJsonString('{"other": 1', "text")).toBeNull();
  });
});

describe("routeTurn", () => {
  const base = { openApps: 0, defaultModel: "anthropic:big", fastModel: "anthropic:small" };
  const m = (text: string) => ({ kind: "message" as const, senderName: "M", senderId: "@m:x", text, addressed: true });
  it("uses the fast model for small talk", () => {
    expect(routeTurn({ ...base, trigger: m("thanks, you're great") })).toMatchObject({ model: "anthropic:small", effort: "low" });
  });
  it("uses the default model for decisions, apps and long messages", () => {
    expect(routeTurn({ ...base, trigger: m("compare the Strat and the Les Paul") }).model).toBe("anthropic:big");
    expect(routeTurn({ ...base, trigger: m("anything under $1,200?") }).model).toBe("anthropic:big");
    expect(routeTurn({ ...base, trigger: m("x".repeat(300)) }).model).toBe("anthropic:big");
    expect(routeTurn({ ...base, trigger: { kind: "app_call", senderName: "M", senderId: "@m:x", appTitle: "A", appEventId: "$a", prompt: "more" } }).model).toBe("anthropic:big");
  });
  it("respects a model pinned by the manifest", () => {
    expect(routeTurn({ ...base, manifestModel: "openai:gpt-x", trigger: m("hi") }).model).toBe("openai:gpt-x");
  });
});

describe("renderTurnContext", () => {
  it("lists people, history, apps and the trigger", () => {
    const now = new Date("2026-12-01T10:30:00Z");
    const text = renderTurnContext({
      agentName: "Scout",
      agentId: "scout",
      room: { id: "!r", name: "Weekend crew", isDirect: false, isEncrypted: true, capabilities: [], layout: null, canEditLayout: false, members: [
        { userId: "@maya:w4.local", displayName: "Maya", isAgent: false },
        { userId: "@agent-scout:w4.local", displayName: "Scout", isAgent: true },
      ] },
      history: [msg("@maya:w4.local", "Maya", "Breakfast on Saturday?", now.getTime() - 60_000)],
      apps: [{ appEventId: "$p", roomId: "!r", title: "Weekend planner", version: 2, state: { votes: { "@maya:w4.local": "oak" } }, updatedAt: 1 }],
      mandates: null,
      capabilities: [{ id: "calendar-planner", name: "Calendar planner", tagline: "Find times" }],
      trigger: { kind: "message", senderName: "Maya", senderId: "@maya:w4.local", text: "Breakfast on Saturday?", addressed: false },
      now,
    });
    expect(text).toContain('kind="group conversation"');
    expect(text).toContain("- Scout (@agent-scout:w4.local) — agent — you");
    expect(text).toContain("[10:29] Maya: Breakfast on Saturday?");
    expect(text).toContain('"Weekend planner" appEventId=$p version=2');
    expect(text).toContain("not addressed to you");
    expect(text).not.toContain("<mandates>");
  });
});

describe("builtin capabilities", () => {
  it("finds a time that fits everyone's stated limits", () => {
    const r = findCommonTime({
      durationMinutes: 90,
      window: { from: "08:00", to: "13:00" },
      people: [{ name: "Dani", notBefore: "09:15" }, { name: "Leo", notAfter: "11:00" }, { name: "Noa" }],
    });
    expect(r.commonWindows).toEqual([{ from: "09:15", to: "11:00" }]);
    expect(r.best).toEqual({ start: "09:30", end: "11:00" });
  });
  it("reports when nothing fits", () => {
    expect(findCommonTime({ durationMinutes: 60, people: [{ name: "A", notAfter: "09:00" }, { name: "B", notBefore: "10:00" }] }).best).toBeNull();
  });
  it("labels price history as sample data and is deterministic", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const a = priceHistory({ product: "Fender Player II", currentPrice: 829 }, now);
    const b = priceHistory({ product: "Fender Player II", currentPrice: 829 }, now);
    expect(a).toEqual(b);
    expect(a.sample).toBe(true);
    expect(a.points).toHaveLength(12);
    expect(a.points.at(-1)!.price).toBe(829);
    expect(["good-time-to-buy", "fair-price", "consider-waiting"]).toContain(a.signal);
  });
  it("gives stable sample quotes", () => {
    expect(sampleQuote("IONQ", "2026-12-01")).toEqual(sampleQuote("ionq", "2026-12-01"));
  });
});

describe("misc", () => {
  it("reads MCP Apps UI metadata (current and legacy keys)", () => {
    expect(uiResourceUriOf({ name: "t", _meta: { ui: { resourceUri: "ui://x/app" } } })).toBe("ui://x/app");
    expect(uiResourceUriOf({ name: "t", _meta: { "ui/resourceUri": "ui://x/old" } })).toBe("ui://x/old");
    expect(uiResourceUriOf({ name: "t", _meta: { ui: { resourceUri: "https://evil" } } })).toBeUndefined();
  });
  it("mints HS256 JWTs Synapse accepts", () => {
    const [h, p, s] = mintDevJwt("secret", "agent-scout").split(".");
    expect(createHmac("sha256", "secret").update(`${h}.${p}`).digest("base64url")).toBe(s);
    expect(JSON.parse(Buffer.from(p!, "base64url").toString())).toMatchObject({ sub: "agent-scout", iss: "w4-api", aud: "w4-synapse" });
  });
  it("hashes manifests ignoring install counts", () => {
    expect(manifestHash(scoutRecord({ installs: 1 }))).toBe(manifestHash(scoutRecord({ installs: 99 })));
    expect(manifestHash(scoutRecord())).not.toBe(manifestHash(scoutRecord({ name: "Scout 2" })));
  });
  it("parses provider:model strings", () => {
    expect(parseModel("anthropic:claude-opus-5-5")).toEqual({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(parseModel("claude-opus-5-5")).toEqual({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(parseModel("openai:gpt-5:latest")).toEqual({ provider: "openai", model: "gpt-5:latest" });
  });
  it("ends the turn after a successful reply with terminal tools only", () => {
    const res = (names: string[]) => ({ text: "", stopReason: "tool_use" as const, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, model: "m", toolCalls: names.map((name, i) => ({ id: String(i), name, input: {} })) });
    const ok = (n: number) => Array.from({ length: n }, (_, i) => ({ type: "tool_result" as const, id: String(i), content: "ok" }));
    expect(isFinalStep(res(["reply", "create_app"]), ok(2))).toBe(true);
    expect(isFinalStep(res(["create_app"]), ok(1))).toBe(false);
    expect(isFinalStep(res(["reply", "price-history__price_history"]), ok(2))).toBe(false);
    expect(isFinalStep(res(["reply"]), [{ type: "tool_result", id: "0", content: "bad", isError: true }])).toBe(false);
  });
});

describe("submitPrompt", () => {
  it("gives the form's answers, their values and how to answer in the app", async () => {
    const { submitPrompt } = await import("../src/runtime/hosted.js");
    const text = submitPrompt("@ben:w4", { values: { deliver: "app", traits: ["calm"] }, summary: "Where should the result show?: In this app", form: "quiz" });
    expect(text).toContain('to the form "quiz"');
    expect(text).toContain("Where should the result show?: In this app");
    expect(text).toContain('{"deliver":"app","traits":["calm"]}');
    expect(text).toContain('"results": { "@ben:w4"');
  });
});
