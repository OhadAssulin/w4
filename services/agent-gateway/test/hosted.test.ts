import { FREE_PRICING } from "@w4/events";
import { describe, expect, it } from "vitest";
import { createLogger } from "@w4/agent-sdk";
import { ProviderRegistry } from "../src/llm/index.js";
import { MockProvider, type MockScript } from "../src/llm/providers/mock.js";
import { CapabilityRegistry } from "../src/capabilities/registry.js";
import { HostedRuntime } from "../src/runtime/hosted.js";
import { PLATFORM_PREAMBLE } from "../src/runtime/prompt.js";
import type { RegistrySource } from "../src/registry/types.js";
import { fakeRoom, msg, scoutRecord } from "./fakes.js";

const log = createLogger({}, "error");
const source: RegistrySource = {
  kind: "dev-fixtures",
  agents: async () => [],
  login: async () => ({ matrixLoginToken: "x", homeserverUrl: "http://hs", mxid: "@x:y" }),
  capabilities: async () => [
    { id: "price-history", name: "Price history", tagline: "Price trends", icon: "chart-line", mcpUrl: "builtin:price-history", headers: {}, publisher: { name: "W4", verified: true }, pricing: FREE_PRICING, suggestedFor: [] },
    { id: "web-research", name: "Web research", tagline: "Searches the web", icon: "globe", mcpUrl: "builtin:web-research", headers: {}, publisher: { name: "W4", verified: true }, pricing: FREE_PRICING, suggestedFor: [] },
  ],
};

function setup(script?: MockScript) {
  const mock = new MockProvider(script);
  const providers = new ProviderRegistry({}, { mock });
  const capabilities = new CapabilityRegistry(source, log, { webSearch: false });
  const runtime = new HostedRuntime(scoutRecord(), { providers, capabilities, defaultModel: "mock:strong", fastModel: "mock:fast", log });
  return { mock, runtime };
}

const ask = (text: string) => ({ kind: "message" as const, senderName: "Maya", senderId: "@maya:w4.local", text, addressed: true });

describe("hosted runtime (mock provider)", () => {
  it("answers a shopping request with a reply and a shortlist app", async () => {
    const { mock, runtime } = setup();
    const { handle, rec } = fakeRoom({ history: [msg("@maya:w4.local", "Maya", "I'm looking for an electric guitar for blues and rock under $1,200")] });
    await runtime.turn(handle, ask("I'm looking for an electric guitar for blues and rock under $1,200"));
    expect(rec.replies).toHaveLength(1);
    expect(rec.replies[0]!.text).toMatch(/comparison/);
    expect(rec.apps).toHaveLength(1);
    expect(rec.apps[0]!.input).toMatchObject({ template: "shortlist" });
    // reply + create_app are terminal: no extra round trip
    expect(mock.requests).toHaveLength(1);
    expect(mock.requests[0]!.model).toBe("strong");
    // People see what Scout is doing while it works.
    expect(rec.activity[0]).toEqual({ label: "Thinking" });
    expect(rec.activity.some((a) => a.label === "Building an app" && a.tool === "create_app")).toBe(true);
  });

  it("routes small talk to the fast model and just replies", async () => {
    const { mock, runtime } = setup();
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, ask("thanks!"));
    expect(mock.requests[0]!.model).toBe("fast");
    expect(rec.replies[0]!.text).toContain("thanks!");
    expect(rec.apps).toHaveLength(0);
  });

  it("builds a stable, cacheable system prompt and the context message", async () => {
    const { mock, runtime } = setup();
    const { handle } = fakeRoom({ history: [msg("@maya:w4.local", "Maya", "hi Scout")] });
    await runtime.turn(handle, ask("hi Scout"));
    const req = mock.requests[0]!;
    expect(req.system[0]).toBe(PLATFORM_PREAMBLE);
    expect(req.system[1]).toContain("You are Scout.");
    expect(req.system.at(-1)).toContain("window.w4");
    const prompt = req.messages[0]!.content as string;
    expect(prompt).toContain("Maya (@maya:w4.local)");
    expect(prompt).toContain("<trigger>");
    expect(prompt).toMatch(/web-research: .*unavailable here/);
    const names = req.tools!.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["reply", "create_app", "update_app", "price-history__price_history"]));
    expect(names.some((n) => n.startsWith("web-research__"))).toBe(false);
    expect(names).not.toContain("record_spend");
    expect(req.tools!.find((t) => t.name === "create_app")!.description).toContain('template "poll"');
  });

  it("feeds tool errors back and lets the model fix its input", async () => {
    let call = 0;
    const { mock, runtime } = setup(() => {
      call++;
      if (call === 1) return { toolCalls: [{ id: "a", name: "create_app", input: { template: "poll", data: { heading: "Lunch", options: [] } } }] };
      return { toolCalls: [{ id: "b", name: "reply", input: { text: "Fixed it." } }] };
    });
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, ask("make a poll for lunch"));
    expect(mock.requests).toHaveLength(2);
    const results = mock.requests[1]!.messages.at(-1)!.content as { type: string; isError?: boolean; content: string }[];
    expect(results[0]).toMatchObject({ type: "tool_result", isError: true });
    expect(results[0]!.content).toMatch(/options/);
    expect(rec.replies.map((r) => r.text)).toEqual(["Fixed it."]);
  });

  it("calls capabilities and returns their (sample) data to the model", async () => {
    let call = 0;
    const { mock, runtime } = setup(() => {
      call++;
      if (call === 1) return { toolCalls: [{ id: "p", name: "price-history__price_history", input: { product: "Fender Player II", currentPrice: 829 } }] };
      return { toolCalls: [{ id: "r", name: "reply", input: { text: "Fair price (estimate)." } }] };
    });
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, ask("is now a good time to buy the Fender Player II?"));
    const result = (mock.requests[1]!.messages.at(-1)!.content as { content: string }[])[0]!.content;
    expect(result).toMatch(/Sample\/estimated data/);
    expect(rec.replies).toHaveLength(1);
  });

  it("apologises once on refusal and posts stray text otherwise", async () => {
    const refusal = setup(() => ({ stopReason: "refusal" }));
    const r1 = fakeRoom();
    await refusal.runtime.turn(r1.handle, ask("compare these"));
    expect(r1.rec.replies.map((r) => r.text)).toEqual(["Sorry, I can't help with that one."]);

    const stray = setup(() => ({ text: "Plain answer.", stopReason: "end_turn" }));
    const r2 = fakeRoom();
    await stray.runtime.turn(r2.handle, ask("hi"));
    expect(r2.rec.replies.map((r) => r.text)).toEqual(["Plain answer."]);
  });

  it("retries once, compactly, after max_tokens", async () => {
    let call = 0;
    const { mock, runtime } = setup(() => (++call === 1 ? { stopReason: "max_tokens" } : { toolCalls: [{ id: "r", name: "reply", input: { text: "Short version." } }] }));
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, ask("compare everything"));
    expect(mock.requests).toHaveLength(2);
    expect(JSON.stringify(mock.requests[1]!.messages.at(-1))).toMatch(/cut off/);
    expect(rec.replies[0]!.text).toBe("Short version.");
  });

  it("updates an open app instead of creating a new one", async () => {
    const apps = [{ appEventId: "$guitars", roomId: "!room:w4.local", title: "Guitar Studio", version: 3, state: { budgetValue: 1200 }, updatedAt: 1 }];
    const { mock, runtime } = setup((req) => {
      const prompt = req.messages[0]!.content as string;
      expect(prompt).toContain("appEventId=$guitars version=3");
      return { toolCalls: [{ id: "u", name: "update_app", input: { appEventId: "$guitars", patch: { budgetValue: 1000 } } }, { id: "r", name: "reply", input: { text: "Lowered the budget." } }] };
    });
    const { handle, rec } = fakeRoom({ apps });
    await runtime.turn(handle, ask("make it under $1,000"));
    expect(rec.updates).toEqual([{ appEventId: "$guitars", patch: { budgetValue: 1000 } }]);
    expect(mock.requests).toHaveLength(1);
  });
});
