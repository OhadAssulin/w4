// Hosted agents: abilities ("@Scout:shortlist") run a directed turn, apps change in
// place (revise_app), and every turn reports what it cost.
import { describe, expect, it } from "vitest";
import { APP_REVISION_GUIDE, createLogger, type Agent, type AppView, type TurnUsage } from "@w4/agent-sdk";
import { FREE_PRICING, type InternalAgent } from "@w4/events";
import { ProviderRegistry } from "../src/llm/index.js";
import { MockProvider, type MockScript } from "../src/llm/providers/mock.js";
import { CapabilityRegistry } from "../src/capabilities/registry.js";
import { ABILITY_HISTORY, HostedRuntime } from "../src/runtime/hosted.js";
import { renderAbility } from "../src/runtime/context.js";
import type { RegistrySource } from "../src/registry/types.js";
import { fakeRoom, msg, scoutRecord } from "./fakes.js";

const log = createLogger({}, "error");
const source: RegistrySource = {
  kind: "dev-fixtures",
  agents: async () => [],
  login: async () => ({ matrixLoginToken: "x", homeserverUrl: "http://hs", mxid: "@x:y" }),
  capabilities: async () => [
    { id: "price-history", name: "Price history", tagline: "Price trends", icon: "chart-line", mcpUrl: "builtin:price-history", headers: {}, publisher: { name: "W4", verified: true }, pricing: FREE_PRICING, suggestedFor: [] },
  ],
};

const SHORTLIST = { name: "shortlist", description: "Shortlist 3–5 options with a pick", hint: "what, budget" };

function setup(record: InternalAgent, script?: MockScript) {
  const mock = new MockProvider(script);
  const providers = new ProviderRegistry({}, { mock });
  const capabilities = new CapabilityRegistry(source, log, { webSearch: false });
  const runtime = new HostedRuntime(record, { providers, capabilities, defaultModel: "mock:strong", fastModel: "mock:fast", log });
  const declared: unknown[] = [];
  const turns: Omit<TurnUsage, "ts">[] = [];
  const agent = {
    ability: (d: unknown) => (declared.push(d), agent),
    onMessage: () => agent,
    onAppCall: () => agent,
    onApproval: () => agent,
    installation: async () => null,
    reportTurn: (u: Omit<TurnUsage, "ts">) => void turns.push(u),
  };
  runtime.attach(agent as unknown as Agent);
  return { mock, runtime, declared, turns };
}

const withAbilities = (abilities: Record<string, { instructions?: string; history?: number; model?: string }> = {}) =>
  scoutRecord({ abilities: [SHORTLIST], runtime: { type: "hosted", systemPrompt: "You are Scout.", capabilities: ["price-history"], generativeApps: true, abilities } });

const ability = (text: string, extra: { instructions?: string } = {}) => ({
  kind: "message" as const,
  senderName: "Maya",
  senderId: "@maya:w4.local",
  text,
  addressed: true,
  eventId: "$m1",
  ability: { name: "shortlist", description: SHORTLIST.description, ...extra },
});

describe("abilities on hosted agents", () => {
  it("declares the listing's abilities on its agent", () => {
    const { declared } = setup(withAbilities());
    expect(declared).toEqual([SHORTLIST]);
  });

  it("runs a directed turn: the ability on top, a short history, no other open apps", async () => {
    const apps = [{ appEventId: "$old", roomId: "!room:w4.local", title: "Old app", version: 1, state: {}, updatedAt: 1 }];
    const { mock, runtime, turns } = setup(withAbilities({ shortlist: { instructions: "Always 3 options.", model: "mock:abilitymodel" } }));
    const { handle, rec } = fakeRoom({ apps, history: [msg("@maya:w4.local", "Maya", "@Scout:shortlist hotels in Nice")] });
    await runtime.turn(handle, ability("hotels in Nice", { instructions: "Always 3 options." }));
    const prompt = mock.requests[0]!.messages[0]!.content as string;
    expect(prompt.startsWith('<ability name="shortlist">')).toBe(true);
    expect(prompt).toContain("Always 3 options.");
    expect(prompt).toContain('used your ability "shortlist":\nhotels in Nice');
    expect(prompt).not.toContain("$old");
    expect(rec.historyAsked).toEqual([ABILITY_HISTORY]);
    expect(mock.requests[0]!.model).toBe("abilitymodel");
    expect(turns[0]).toMatchObject({ trigger: "message", ability: "shortlist", mode: "directed", eventId: "$m1", model: "mock:abilitymodel", modelCalls: 1 });
    expect(turns[0]!.firstWordMs).not.toBeNull();
  });

  it("a general turn reads 40 messages and reports mode general", async () => {
    const { runtime, turns } = setup(withAbilities());
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, { kind: "message", senderName: "Maya", senderId: "@maya:w4.local", text: "thanks!", addressed: true });
    expect(rec.historyAsked).toEqual([40]);
    expect(turns[0]).toMatchObject({ mode: "general", inputTokens: 0, costUsd: 0 });
    expect(turns[0]!.ability).toBeUndefined();
  });
});

describe("changing apps in place on hosted agents", () => {
  const ref: AppView = { appEventId: "$guitars", title: "Guitar Studio", summary: "", agent: "@agent-scout:w4.local", mine: true, revision: 0, state: { likes: {} }, version: 2, source: { template: "shortlist", data: { title: "Guitars" } } };

  it("shows referenced apps and offers revise_app with its guide", async () => {
    const { mock, runtime } = setup(scoutRecord());
    const { handle } = fakeRoom();
    await runtime.turn(handle, { kind: "message", senderName: "Maya", senderId: "@maya:w4.local", text: "@Guitar Studio add a price filter", addressed: true }, [ref]);
    const req = mock.requests[0]!;
    const prompt = req.messages[0]!.content as string;
    expect(prompt).toContain("<referenced_apps>");
    expect(prompt).toContain('App "Guitar Studio" appEventId=$guitars · yours: change it with revise_app');
    expect(req.tools!.map((t) => t.name)).toEqual(expect.arrayContaining(["get_app", "revise_app"]));
    expect(req.system.at(-1)).toContain(APP_REVISION_GUIDE);
  });

  it("changes the app with revise_app and ends the turn with the reply", async () => {
    const { mock, runtime } = setup(scoutRecord(), () => ({
      toolCalls: [
        { id: "v", name: "revise_app", input: { appEventId: "$guitars", note: "Added a price filter", data: { title: "Guitars" } } },
        { id: "r", name: "reply", input: { text: "Added a price filter to Guitar Studio." } },
      ],
    }));
    const { handle, rec } = fakeRoom();
    await runtime.turn(handle, { kind: "message", senderName: "Maya", senderId: "@maya:w4.local", text: "@Guitar Studio add a price filter", addressed: true }, [ref]);
    expect(rec.revisions).toEqual([{ appEventId: "$guitars", change: { note: "Added a price filter", data: { title: "Guitars" } } }]);
    expect(rec.apps).toHaveLength(0);
    expect(mock.requests).toHaveLength(1);
  });

  it("doesn't offer revise_app to agents that can't post apps", async () => {
    const { mock, runtime } = setup(scoutRecord({ scopes: ["read_conversation", "post_messages"] }));
    const { handle } = fakeRoom();
    await runtime.turn(handle, { kind: "message", senderName: "Maya", senderId: "@maya:w4.local", text: "hi", addressed: true });
    const names = mock.requests[0]!.tools!.map((t) => t.name);
    expect(names).toContain("get_app");
    expect(names).not.toContain("revise_app");
  });
});

it("renderAbility names the job and adds the private instructions", () => {
  expect(renderAbility({ name: "vote", description: "Run a quick vote", instructions: "  Use the poll template.  " })).toBe(
    '<ability name="vote">\nThis message uses your ability "vote": Run a quick vote. Do that job, with only what it needs.\nUse the poll template.\n</ability>',
  );
});
