import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SIGNATURE_HEADER, WebhookResponse, sign, verify } from "../src/webhook/protocol.js";
import { postWebhook } from "../src/webhook/client.js";
import { buildPayload } from "../src/webhook/runtime.js";

const payload = buildPayload(
  "message",
  { id: "pyhook", mxid: "@agent-pyhook:w4.local" },
  { id: "!r", name: "Room", isDirect: true, isEncrypted: true, capabilities: [], layout: null, canEditLayout: false, members: [{ userId: "@maya:w4.local", displayName: "Maya", isAgent: false }] },
  { sender: "@maya:w4.local", senderName: "Maya", body: "hi", eventId: "$1", ts: 1 },
  [{ eventId: "$0", sender: "@maya:w4.local", senderName: "Maya", isAgent: false, isMe: false, ts: 0, kind: "text", body: "earlier" }],
);

describe("webhook signing", () => {
  it("is hex HMAC-SHA256 of the raw body", () => {
    const body = JSON.stringify({ a: 1 });
    expect(sign("s3cret", body)).toBe(createHmac("sha256", "s3cret").update(body).digest("hex"));
    expect(verify("s3cret", body, sign("s3cret", body))).toBe(true);
    expect(verify("s3cret", body + " ", sign("s3cret", body))).toBe(false);
    expect(verify("other", body, sign("s3cret", body))).toBe(false);
  });
});

describe("buildPayload", () => {
  it("matches the contract shape", () => {
    expect(payload).toEqual({
      type: "message",
      agent: { id: "pyhook", mxid: "@agent-pyhook:w4.local" },
      room: { id: "!r", name: "Room", members: [{ userId: "@maya:w4.local", displayName: "Maya", isAgent: false }] },
      event: { sender: "@maya:w4.local", senderName: "Maya", body: "hi", eventId: "$1", ts: 1 },
      history: [{ sender: "@maya:w4.local", senderName: "Maya", body: "earlier", ts: 0 }],
    });
  });
});

function fakeFetch(responses: (() => Response | Promise<Response>)[]) {
  const calls: { headers: Record<string, string>; body: string }[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    calls.push({ headers: init.headers as Record<string, string>, body: String(init.body) });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next();
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("postWebhook", () => {
  it("signs the exact body it sends and parses the response", async () => {
    const { impl, calls } = fakeFetch([() => Response.json({ messages: [{ text: "Hello", suggestions: [{ label: "Again" }] }] })]);
    const res = await postWebhook("http://hook", "k", payload, { fetchImpl: impl });
    expect(res.messages[0]!.text).toBe("Hello");
    expect(calls[0]!.headers[SIGNATURE_HEADER]).toBe(sign("k", calls[0]!.body));
  });
  it("retries once on 5xx and network errors", async () => {
    const { impl, calls } = fakeFetch([() => new Response("boom", { status: 502 }), () => Response.json({})]);
    await expect(postWebhook("http://hook", "k", payload, { fetchImpl: impl })).resolves.toMatchObject({ messages: [] });
    expect(calls).toHaveLength(2);
    const failing = fakeFetch([() => Promise.reject(new TypeError("fetch failed")), () => Promise.reject(new TypeError("fetch failed"))]);
    await expect(postWebhook("http://hook", "k", payload, { fetchImpl: failing.impl })).rejects.toThrow("fetch failed");
    expect(failing.calls).toHaveLength(2);
  });
  it("does not retry 4xx", async () => {
    const { impl, calls } = fakeFetch([() => new Response("bad signature", { status: 401 }), () => Response.json({})]);
    await expect(postWebhook("http://hook", "k", payload, { fetchImpl: impl })).rejects.toThrow("401");
    expect(calls).toHaveLength(1);
  });
  it("times out slow agents", async () => {
    const slow = (async (_u: string, init: RequestInit) =>
      new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as unknown as typeof fetch;
    await expect(postWebhook("http://hook", "k", payload, { fetchImpl: slow, timeoutMs: 30, retries: 0 })).rejects.toThrow();
  });
  it("accepts an empty body as 'nothing to do'", async () => {
    const { impl } = fakeFetch([() => new Response("", { status: 200 })]);
    await expect(postWebhook("http://hook", "k", payload, { fetchImpl: impl })).resolves.toMatchObject({ messages: [], apps: [] });
  });
});

describe("WebhookResponse", () => {
  it("maps the contract's response fields", () => {
    const r = WebhookResponse.parse({
      messages: [{ text: "hi", suggestions: ["Next"] }],
      apps: [{ title: "Counter", html: "<p>hi</p>", state: { n: 1 } }],
      appResult: { structuredContent: { n: 1 } },
      appState: { patch: { n: 2 } },
    });
    expect(r.apps[0]).toMatchObject({ title: "Counter", summary: "", state: { n: 1 } });
    expect(r.appState?.patch).toEqual({ n: 2 });
  });
});
