import { describe, expect, it } from "vitest";
import type { AiConnection, AiEvent, Fetch } from "@w4/ai";
import type { AiState, DeviceSetup } from "../../shared/ai";
import { AiCore, type DeviceAccess } from "./core";
import type { StoredAi } from "./state";

const SETUP: DeviceSetup = { kind: "litellm", host: "proxy.example", from: "claude-code", bedrock: true };
const MODEL_INFO = {
  data: [
    { model_name: "bedrock-claude-sonnet-5-5", litellm_params: { model: "bedrock/global.anthropic.claude-sonnet-5-5" }, model_info: { mode: "chat", max_input_tokens: 1_000_000 } },
    { model_name: "bedrock-claude-sonnet-5", litellm_params: { model: "global.anthropic.claude-sonnet-5" }, model_info: { mode: "chat", max_input_tokens: 1_000_000 } },
    { model_name: "openai-gpt-6-2-sol", litellm_params: { model: "bedrock_mantle/openai.gpt-6.2-sol" }, model_info: { mode: "responses", max_input_tokens: 922_000 } },
  ],
};

const sse = (text: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`;

/** A fake network: model lists per host, and chat replies. */
function network(opts: { proxy?: number; openai?: number; reply?: () => Response } = {}) {
  const calls: string[] = [];
  const fetch: Fetch = async (url, init) => {
    calls.push(`${init.method ?? "GET"} ${url}`);
    if (url.endsWith("/v1/model/info")) return opts.proxy && opts.proxy !== 200 ? new Response(null, { status: opts.proxy }) : Response.json(MODEL_INFO);
    if (url.startsWith("https://api.openai.com/v1/models")) {
      return opts.openai && opts.openai !== 200 ? new Response(null, { status: opts.openai }) : Response.json({ data: [{ id: "gpt-6.2-sol" }, { id: "gpt-6-luna" }] });
    }
    if (url.endsWith("/chat/completions")) return opts.reply?.() ?? new Response(sse("Hello"), { headers: { "content-type": "text/event-stream" } });
    return new Response(null, { status: 404 });
  };
  return { fetch, calls };
}

const device = (setup: DeviceSetup | null = SETUP): DeviceAccess => ({
  detect: () => setup,
  connection: (): AiConnection | null => (setup ? { kind: "litellm", baseUrl: "https://proxy.example", key: "tok" } : null),
});

async function open(opts: { fetch: Fetch; device?: DeviceAccess | null; account?: () => string | null }) {
  let saved: StoredAi | null = null;
  const events: AiEvent[] = [];
  const changes: AiState[] = [];
  const core = await AiCore.open({
    storage: { load: async () => saved, save: async (d) => void (saved = structuredClone(d)) },
    fetch: opts.fetch,
    account: async () => (opts.account ? opts.account() : "@ava:w4"),
    device: opts.device === null ? undefined : (opts.device ?? device()),
    onChange: (s) => changes.push(s),
    onEvent: (e) => events.push(e),
  });
  return { core, events, changes, saved: () => saved };
}

const flush = () => new Promise((r) => setTimeout(r, 10));
const summarize = { kind: "summarize-text" as const, text: "hello", source: { kind: "messages" as const }, truncated: false };

describe("App AI's core: the switch, the connection and the gate", () => {
  it("starts off, with nothing able to run", async () => {
    const { core } = await open({ fetch: network().fetch });
    const s = core.state();
    expect(s).toMatchObject({ enabled: false, ready: false, source: "device", deviceSupported: true });
    expect(s.device.setup).toEqual(SETUP);
    expect(core.can("summaries")).toBe(false);
  });

  it("turning it on tests this Mac's setup, picks Claude Sonnet newest, and opens the gate", async () => {
    const net = network();
    const { core } = await open({ fetch: net.fetch });
    const s = await core.setEnabled(true);
    expect(net.calls).toEqual(["GET https://proxy.example/v1/model/info"]);
    expect(s.device.health).toMatchObject({ state: "works", models: 3 });
    expect(s.choice).toEqual({ vendor: "claude", family: "sonnet", version: "latest" });
    expect(s.model?.id).toBe("bedrock-claude-sonnet-5-5");
    expect(s.ready).toBe(true);
    expect(s.host).toBe("proxy.example");
    expect(core.can("summaries")).toBe(true);
  });

  it("closes the gate per feature, and when App AI is off", async () => {
    const { core } = await open({ fetch: network().fetch });
    await core.setEnabled(true);
    await core.setPrefs({ features: { translate: false } as never });
    expect(core.can("translate")).toBe(false);
    expect(core.can("summaries")).toBe(true);
    await core.setEnabled(false);
    expect(core.can("summaries")).toBe(false);
  });

  it("a rejected token: the gate stays closed and the state says why", async () => {
    const { core } = await open({ fetch: network({ proxy: 401 }).fetch });
    const s = await core.setEnabled(true);
    expect(s.device.health).toEqual({ state: "rejected", message: "The proxy rejected the token." });
    expect(s.ready).toBe(false);
  });

  it("no setup on this device: nothing to test", async () => {
    const { core } = await open({ fetch: network().fetch, device: device(null) });
    const s = await core.setEnabled(true);
    expect(s.device).toEqual({ setup: null, health: { state: "untested" } });
    expect(s.ready).toBe(false);
  });

  it("a pinned version that's gone falls back to the newest, and says so", async () => {
    const { core } = await open({ fetch: network().fetch });
    await core.setEnabled(true);
    const s = await core.setModel({ vendor: "claude", family: "sonnet", version: "4.5" });
    expect(s.model?.version).toBe("5.5");
    expect(s.notice).toBe("Sonnet 4.5 isn't available any more. Using 5.5.");
    expect((await core.setModel({ vendor: "claude", family: "sonnet", version: "5" })).notice).toBeNull();
  });

});

describe("App AI's core: keys, tasks and what's kept", () => {
  it("an API key is tested before it's saved, and a rejected one isn't saved", async () => {
    const { core, saved } = await open({ fetch: network({ openai: 401 }).fetch, device: null });
    expect(await core.setKey("gpt", "sk-bad")).toEqual({ ok: false, error: "OpenAI rejected the key." });
    expect(saved()).toBeNull();
  });

  it("a saved key offers only its vendor's models, and stays with the account that saved it", async () => {
    let account: string | null = "@ava:w4";
    const { core } = await open({ fetch: network().fetch, device: null, account: () => account });
    await core.setEnabled(true);
    const res = await core.setKey("gpt", "  sk-good-1234 ");
    expect(res.ok).toBe(true);
    const s = res.ok ? res.state : core.state();
    expect(s.source).toBe("keys");
    expect(s.keys.gpt).toMatchObject({ vendor: "gpt", last4: "1234", health: { state: "works" } });
    expect(JSON.stringify(s)).not.toContain("sk-good");
    expect(s.catalog.every((m) => m.vendor === "gpt")).toBe(true);
    expect(s.choice).toEqual({ vendor: "gpt", family: "sol", version: "latest" });
    expect(s.host).toBe("api.openai.com");
    expect(s.ready).toBe(true);
    account = "@ben:w4";
    const ben = await core.refresh();
    expect(ben.keys).toEqual({});
    expect(ben.ready).toBe(false);
    account = "@ava:w4";
    expect((await core.removeKey("gpt")).keys).toEqual({});
  });

  it("runs a task: deltas, the final text, done", async () => {
    const { core, events } = await open({ fetch: network().fetch });
    await core.setEnabled(true);
    core.run("r1", summarize);
    await flush();
    expect(events).toEqual([
      { id: "r1", type: "delta", text: "Hello" },
      { id: "r1", type: "text", text: "Hello" },
      { id: "r1", type: "done" },
    ]);
  });

  it("refuses a task while App AI or its feature is off", async () => {
    const { core, events } = await open({ fetch: network().fetch });
    core.run("r1", summarize);
    await core.setEnabled(true);
    await core.setPrefs({ features: { summaries: false } as never });
    core.run("r2", summarize);
    expect(events.map((e) => [e.id, e.type, "code" in e && e.code])).toEqual([["r1", "error", "off"], ["r2", "error", "off"]]);
  });

  it("a token rejected mid-use closes the gate", async () => {
    let status = 200;
    const net = network({ reply: () => new Response(JSON.stringify({ error: { message: "expired" } }), { status }) });
    const { core, events } = await open({ fetch: net.fetch });
    await core.setEnabled(true);
    status = 401;
    core.run("r1", summarize);
    await flush();
    expect(events.at(-1)).toMatchObject({ type: "error", code: "auth" });
    expect(core.state().device.health.state).toBe("rejected");
    expect(core.can("summaries")).toBe(false);
  });

  it("turning App AI off cancels running requests", async () => {
    const hanging = () => new Response(new ReadableStream({ start() {} }), { status: 200 });
    const { core, events } = await open({ fetch: network({ reply: hanging }).fetch });
    await core.setEnabled(true);
    core.run("r1", summarize);
    await flush();
    await core.setEnabled(false);
    await flush();
    expect(events).toEqual([{ id: "r1", type: "error", code: "aborted", message: "Cancelled" }]);
  });

  it("keeps what it saved: a reopened core has the same switch, choice and key", async () => {
    let saved: StoredAi | null = null;
    const storage = { load: async () => saved, save: async (d: StoredAi) => void (saved = structuredClone(d)) };
    const base = { storage, fetch: network().fetch, account: async () => "@ava:w4", onChange: () => undefined, onEvent: () => undefined };
    const first = await AiCore.open({ ...base, device: device() });
    await first.setEnabled(true);
    await first.setModel({ vendor: "gpt", family: "sol", version: "6.2" });
    const again = await AiCore.open({ ...base, device: device() });
    expect(again.state()).toMatchObject({ enabled: true, ready: true, choice: { vendor: "gpt", family: "sol", version: "6.2" }, model: { id: "openai-gpt-6-2-sol" } });
  });
});
