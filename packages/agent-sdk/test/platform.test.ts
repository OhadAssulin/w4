import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger, PlatformApi, reachOut } from "../src/index.js";
import type { AgentCore } from "../src/core.js";

const log = createLogger({ agent: "test" }, "error");
const install = (userId: string) => ({
  userId,
  displayName: "Alex",
  status: "active",
  plan: null,
  settings: { city: "Lisbon" },
  permissions: { people: { mode: "selected", allow: [] }, groups: { mode: "none", allow: [] }, agents: { mode: "none", allow: [] } },
  installedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

function mockFetch(handler: (url: string, init: RequestInit) => { status: number; body: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const { status, body } = handler(url, init);
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("PlatformApi", () => {
  it("authenticates as the agent, caches installs and maps 404 to null", async () => {
    const calls = mockFetch((url) =>
      url.includes("%40alex") ? { status: 200, body: install("@alex:w4.test") } : { status: 404, body: { error: { code: "not_found", message: "no" } } },
    );
    const api = new PlatformApi("http://api.test/", () => "syt_agent", log);
    expect((await api.installation("@alex:w4.test"))?.settings).toEqual({ city: "Lisbon" });
    await api.installation("@alex:w4.test");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("http://api.test/agent-api/installs/%40alex%3Aw4.test");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe("Bearer syt_agent");
    expect(await api.installation("@maya:w4.test")).toBeNull();
    await api.installation("@alex:w4.test", { fresh: true });
    expect(calls).toHaveLength(3);
  });
});

describe("reachOut", () => {
  it("asks first, then opens one conversation with the allowed people and the person it acts for", async () => {
    const outreach: unknown[] = [];
    mockFetch((url, init) => {
      // Alex added this Planner and named it Yael.
      if (url.includes("/agent-api/installs/")) return { status: 200, body: { ...install("@alex:w4.test"), persona: { name: "Yael" } } };
      outreach.push(JSON.parse(String(init.body)));
      return {
        status: 200,
        body: {
          allowed: false,
          grantId: "og_1",
          expiresAt: new Date().toISOString(),
          targets: [
            { target: "@maya:w4.test", kind: "person", allowed: true },
            { target: "@agent-noa:w4.test", kind: "agent", allowed: false, reason: "Alex hasn't let Yael talk to other agents." },
          ],
        },
      };
    });
    const created: Record<string, unknown>[] = [];
    const sent: unknown[] = [];
    const core = {
      userId: "@agent-yael:w4.test",
      displayName: "Planner",
      log,
      rooms: { invalidate: () => undefined },
      sent: { add: () => undefined },
      client: {
        getUserProfile: async () => ({ displayname: "Alex" }),
        createRoom: async (opts: Record<string, unknown>) => {
          created.push(opts);
          return "!new:w4.test";
        },
        sendEvent: async (_room: string, _type: string, content: unknown) => {
          sent.push(content);
          return "$e";
        },
        getJoinedRooms: async () => [],
      },
    } as unknown as AgentCore;
    const api = new PlatformApi("http://api.test", () => "syt", log);
    const res = await reachOut(core, api, { onBehalfOf: "@alex:w4.test", to: ["@maya:w4.test", "noa"], text: "When are you free?", purpose: "Dinner plans" });
    expect(outreach[0]).toEqual({ onBehalfOf: "@alex:w4.test", people: ["@maya:w4.test"], agents: ["noa"], groups: [] });
    expect(res.roomId).toBe("!new:w4.test");
    expect(res.denied.map((d) => d.target)).toEqual(["@agent-noa:w4.test"]);
    expect(created[0]).toMatchObject({ name: "Yael for Alex", invite: ["@alex:w4.test", "@maya:w4.test"] });
    // Room v12+: the creator must not be listed in power_level_content_override.users.
    expect((created[0]?.power_level_content_override as Record<string, unknown>).users).toBeUndefined();
    // Everyone may join a call, and only the agent records whom it started the conversation for.
    const events = (created[0]?.power_level_content_override as { events: Record<string, number> }).events;
    expect(events).toMatchObject({ "org.matrix.msc3401.call.member": 0, "w4.delegation": 100, "m.room.power_levels": 100 });
    const state = created[0]?.initial_state as { type: string; content: Record<string, unknown> }[];
    expect(state.find((s) => s.type === "w4.delegation")?.content).toEqual({ agent: "@agent-yael:w4.test", onBehalfOf: "@alex:w4.test", onBehalfOfName: "Alex", grantId: "og_1", purpose: "Dinner plans" });
    expect(sent).toHaveLength(1);
  });
});

describe("reactions", () => {
  it("annotate the message with one emoji", async () => {
    const { RoomHandle } = await import("../src/index.js");
    const sent: { type: string; content: unknown }[] = [];
    const core = { log, sent: { add: () => undefined }, client: { sendEvent: async (_r: string, type: string, content: unknown) => (sent.push({ type, content }), "$r") } } as unknown as AgentCore;
    await new RoomHandle(core, "!room").react("$msg", " 🍣 ");
    expect(sent).toEqual([{ type: "m.reaction", content: { "m.relates_to": { rel_type: "m.annotation", event_id: "$msg", key: "🍣" } } }]);
    await expect(new RoomHandle(core, "!room").react("$msg", "")).rejects.toThrow(/one emoji/);
  });
});
