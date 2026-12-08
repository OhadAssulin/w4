// A fake fetch for the adapters: records requests and answers with canned SSE streams, split into chunks at
// awkward places, the way networks deliver them.

import type { Fetch } from "../src/types";

export interface Recorded {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A body that streams `text` in pieces of `size` characters. */
export function streamOf(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream({
    pull(ctrl) {
      if (at >= bytes.length) return ctrl.close();
      ctrl.enqueue(bytes.slice(at, at + size));
      at += size;
    },
  });
}

export const sse = (events: (string | { event?: string; data: unknown })[]): string =>
  events.map((e) => {
    if (typeof e === "string") return `data: ${e}\n\n`;
    const data = typeof e.data === "string" ? e.data : JSON.stringify(e.data);
    return `${e.event ? `event: ${e.event}\n` : ""}data: ${data}\n\n`;
  }).join("");

/** Chat completions deltas for `text`, a few characters each, ending with [DONE]. */
export function chatStream(text: string): string {
  const parts = text.match(/[\s\S]{1,5}/g) ?? [];
  return sse([...parts.map((p) => ({ data: { choices: [{ delta: { content: p } }] } })), "[DONE]"]);
}

export type Reply = string | { status: number; body?: unknown; headers?: Record<string, string> } | ((req: Recorded) => string | { status: number; body?: unknown });

/** A fetch that answers each request with the next reply. */
export function fakeFetch(replies: Reply[]): { fetch: Fetch; requests: Recorded[] } {
  const requests: Recorded[] = [];
  const queue = [...replies];
  const fetch: Fetch = async (url, init) => {
    if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const req: Recorded = { url, headers, body: JSON.parse(String(init.body)) };
    requests.push(req);
    let reply = queue.shift();
    if (reply === undefined) throw new Error(`no reply left for ${url}`);
    if (typeof reply === "function") reply = reply(req);
    if (typeof reply === "string") return new Response(streamOf(reply), { status: 200, headers: { "content-type": "text/event-stream" } });
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers: "headers" in reply ? reply.headers : undefined });
  };
  return { fetch, requests };
}

export const signal = () => new AbortController().signal;
