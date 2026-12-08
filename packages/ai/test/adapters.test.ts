import { describe, expect, it } from "vitest";
import { collectText, streamText } from "../src/client";
import { sseData, sseEvents } from "../src/stream";
import { AiError, type AiConnection, type AiRequest } from "../src/types";
import { chatStream, fakeFetch, signal, sse, streamOf } from "./helpers";

const litellm: AiConnection = { kind: "litellm", baseUrl: "https://proxy.example/", key: "sk-test" };
const openai: AiConnection = { kind: "openai", baseUrl: "https://api.openai.com", key: "sk-oa" };
const anthropic: AiConnection = { kind: "anthropic", baseUrl: "https://api.anthropic.com", key: "sk-ant" };

const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: "m", vendor: "claude", system: "sys", maxTokens: 100, messages: [{ role: "user", content: "hi", cache: true }], ...over,
});

async function all(gen: AsyncGenerator<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const d of gen) out.push(d);
  return out;
}

describe("SSE", () => {
  it("reads events split across chunks, with CRLF, comments and a last block without a blank line", async () => {
    const text = ": keep-alive\r\n\r\nevent: a\r\ndata: one\r\n\r\ndata: two\ndata: lines\n\ndata: tail";
    const events = [];
    for await (const e of sseEvents(streamOf(text, 3))) events.push(e);
    expect(events).toEqual([{ event: "a", data: "one" }, { event: undefined, data: "two\nlines" }, { event: undefined, data: "tail" }]);
  });
  it("sseData joins data lines", () => {
    expect(sseData("event: x\ndata: a\ndata:b")).toBe("a\nb");
  });
});

describe("chat completions (LiteLLM)", () => {
  it("streams content and sends the OpenAI-compatible body", async () => {
    const { fetch, requests } = fakeFetch([chatStream("Hello there, world")]);
    const text = await collectText(litellm, req(), { fetch, signal: signal() });
    expect(text).toBe("Hello there, world");
    const r = requests[0]!;
    expect(r.url).toBe("https://proxy.example/v1/chat/completions");
    expect(r.headers.authorization).toBe("Bearer sk-test");
    expect(r.body).toMatchObject({ model: "m", stream: true, max_tokens: 100 });
    expect(r.body.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: [{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }] },
    ]);
  });
  it("sends GPT messages as plain strings and structured output as json_schema", async () => {
    const { fetch, requests } = fakeFetch([chatStream("{}")]);
    await collectText(litellm, req({ vendor: "gpt", json: { name: "x", schema: { type: "object" } } }), { fetch, signal: signal() });
    expect(requests[0]!.body.messages).toEqual([{ role: "system", content: "sys" }, { role: "user", content: "hi" }]);
    expect(requests[0]!.body.response_format).toEqual({ type: "json_schema", json_schema: { name: "x", schema: { type: "object" }, strict: true } });
  });
  it("reads a tool call's arguments as the reply", async () => {
    const stream = sse([{ data: { choices: [{ delta: { tool_calls: [{ function: { arguments: '{"a":' } }] } }] } }, { data: { choices: [{ delta: { tool_calls: [{ function: { arguments: "1}" } }] } }] } }, "[DONE]"]);
    const { fetch } = fakeFetch([stream]);
    expect(await collectText(litellm, req(), { fetch, signal: signal() })).toBe('{"a":1}');
  });
  it("turns an error inside the stream into an AiError, and doesn't retry a bad request", async () => {
    const { fetch, requests } = fakeFetch([sse([{ data: { error: { message: "context too long", type: "invalid_request_error" } } }])]);
    await expect(collectText(litellm, req(), { fetch, signal: signal() })).rejects.toMatchObject({ code: "request", message: "proxy.example stopped: context too long" });
    expect(requests).toHaveLength(1);
  });
  it("retries a server error reported inside the stream", async () => {
    const { fetch, requests } = fakeFetch([sse([{ data: { error: { message: "upstream", type: "api_error" } } }]), chatStream("fine")]);
    expect(await collectText(litellm, req(), { fetch, signal: signal() })).toBe("fine");
    expect(requests).toHaveLength(2);
  });
});

describe("responses (OpenAI key)", () => {
  it("streams output text and sends instructions, input and the text format", async () => {
    const stream = sse([
      { event: "response.created", data: { type: "response.created" } },
      { event: "response.output_text.delta", data: { type: "response.output_text.delta", delta: "Hi" } },
      { event: "response.output_text.delta", data: { type: "response.output_text.delta", delta: " you" } },
      { event: "response.completed", data: { type: "response.completed" } },
    ]);
    const { fetch, requests } = fakeFetch([stream]);
    const text = await collectText(openai, req({ vendor: "gpt", json: { name: "t", schema: { type: "object" } } }), { fetch, signal: signal() });
    expect(text).toBe("Hi you");
    const r = requests[0]!;
    expect(r.url).toBe("https://api.openai.com/v1/responses");
    expect(r.body).toMatchObject({ instructions: "sys", store: false, max_output_tokens: 100, input: [{ role: "user", content: "hi" }] });
    expect(r.body.text).toEqual({ format: { type: "json_schema", name: "t", schema: { type: "object" }, strict: true } });
  });
  it("reports a failed response and a refusal", async () => {
    const failed = sse([{ data: { type: "response.failed", response: { error: { message: "boom" } } } }]);
    const refused = sse([{ data: { type: "response.refusal.delta", delta: "No." } }, { data: { type: "response.completed" } }]);
    const { fetch } = fakeFetch([failed, failed, refused]);
    await expect(collectText(openai, req(), { fetch, signal: signal() })).rejects.toMatchObject({ message: "api.openai.com stopped: boom" });
    await expect(collectText(openai, req(), { fetch, signal: signal() })).rejects.toMatchObject({ code: "bad-output" });
  });
});

describe("messages (Anthropic key)", () => {
  it("streams text, sends the key, the version, cache_control and (in a web view) the browser header", async () => {
    const stream = sse([
      { event: "message_start", data: { type: "message_start" } },
      { event: "content_block_delta", data: { type: "content_block_delta", delta: { type: "text_delta", text: "Sha" } } },
      { event: "content_block_delta", data: { type: "content_block_delta", delta: { type: "text_delta", text: "lom" } } },
      { event: "message_stop", data: { type: "message_stop" } },
    ]);
    const { fetch, requests } = fakeFetch([stream]);
    expect(await collectText(anthropic, req(), { fetch, signal: signal(), browser: true })).toBe("Shalom");
    const r = requests[0]!;
    expect(r.url).toBe("https://api.anthropic.com/v1/messages");
    expect(r.headers).toMatchObject({ "x-api-key": "sk-ant", "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" });
    expect(r.body).toMatchObject({ system: "sys", max_tokens: 100 });
    expect(r.body.messages).toEqual([{ role: "user", content: [{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }] }]);
  });
  it("forces a tool for structured output and reads its streamed input", async () => {
    const stream = sse([
      { data: { type: "content_block_delta", delta: { type: "input_json_delta", partial_json: '{"from":"He' } } },
      { data: { type: "content_block_delta", delta: { type: "input_json_delta", partial_json: 'brew"}' } } },
      { data: { type: "message_stop" } },
    ]);
    const { fetch, requests } = fakeFetch([stream]);
    const text = await collectText(anthropic, req({ json: { name: "translation", schema: { type: "object" } } }), { fetch, signal: signal() });
    expect(text).toBe('{"from":"Hebrew"}');
    expect(requests[0]!.body.tool_choice).toEqual({ type: "tool", name: "translation" });
    expect(requests[0]!.headers["anthropic-dangerous-direct-browser-access"]).toBeUndefined();
  });
});

describe("errors, retries and cancelling", () => {
  it("maps a 400 to request, without retrying", async () => {
    const { fetch, requests } = fakeFetch([{ status: 400, body: { error: { message: "bad model" } } }]);
    await expect(collectText(litellm, req(), { fetch, signal: signal() })).rejects.toMatchObject({ code: "request", status: 400 });
    expect(requests).toHaveLength(1);
  });
  it("maps 401 to auth, without retrying", async () => {
    const { fetch, requests } = fakeFetch([{ status: 401, body: { error: { message: "invalid key" } } }]);
    const err = await collectText(litellm, req(), { fetch, signal: signal() }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err).toMatchObject({ code: "auth", status: 401, message: "proxy.example answered 401: invalid key" });
    expect(requests).toHaveLength(1);
  });
  it("retries a 429 once, after Retry-After", async () => {
    const { fetch, requests } = fakeFetch([{ status: 429, headers: { "retry-after": "0" } }, chatStream("ok")]);
    expect(await collectText(litellm, req(), { fetch, signal: signal() })).toBe("ok");
    expect(requests).toHaveLength(2);
  });
  it("gives up after a second 5xx", async () => {
    const { fetch } = fakeFetch([{ status: 503, headers: { "retry-after": "0" } }, { status: 502 }]);
    await expect(collectText(litellm, req(), { fetch, signal: signal() })).rejects.toMatchObject({ code: "server", status: 502 });
  });
  it("is 'aborted' when the caller cancels", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { fetch } = fakeFetch([chatStream("x")]);
    await expect(collectText(litellm, req(), { fetch, signal: ctrl.signal })).rejects.toMatchObject({ code: "aborted" });
  });
  it("ends a stream that goes quiet", async () => {
    const hanging = () => new Response(new ReadableStream({ start() {} }), { status: 200 });
    const fetch = async () => hanging();
    const gen = streamText(litellm, req(), { fetch, signal: signal() }, 30);
    await expect(all(gen)).rejects.toMatchObject({ code: "network", message: "The model stopped answering" });
  });
  it("is 'network' when the server can't be reached", async () => {
    const fetch = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(collectText(litellm, req(), { fetch, signal: signal() })).rejects.toMatchObject({ code: "network", message: "Couldn't reach proxy.example" });
  });
});
