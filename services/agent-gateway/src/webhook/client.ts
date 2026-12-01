// POST a signed payload to a webhook agent: 15s timeout, one retry on
// network errors, timeouts and 5xx.
import type { Logger } from "@w4/agent-sdk";
import { SIGNATURE_HEADER, WebhookResponse, sign, type WebhookPayload } from "./protocol.js";

export const WEBHOOK_TIMEOUT_MS = 15_000;

export class WebhookError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "WebhookError";
  }
}

export interface PostOptions {
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
  log?: Logger;
}

export async function postWebhook(url: string, secret: string, payload: WebhookPayload, opts: PostOptions = {}): Promise<WebhookResponse> {
  const body = JSON.stringify(payload);
  const headers = { "content-type": "application/json", [SIGNATURE_HEADER]: sign(secret, body), "user-agent": "Web4-Agent-Gateway/0.1" };
  const doFetch = opts.fetchImpl ?? fetch;
  const attempts = 1 + (opts.retries ?? 1);
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await doFetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(opts.timeoutMs ?? WEBHOOK_TIMEOUT_MS) });
      if (res.status >= 500) throw new WebhookError(`webhook answered ${res.status}`, res.status);
      if (!res.ok) {
        // 4xx: the agent rejected the request (bad signature, bug); retrying won't help.
        throw Object.assign(new WebhookError(`webhook answered ${res.status}`, res.status), { final: true });
      }
      const text = await res.text();
      if (!text.trim()) return WebhookResponse.parse({});
      return WebhookResponse.parse(JSON.parse(text));
    } catch (err) {
      lastErr = err;
      if ((err as { final?: boolean }).final || err instanceof SyntaxError || (err as Error).name === "ZodError") break;
      if (attempt < attempts) opts.log?.warn("webhook failed, retrying once", { url: new URL(url).host, error: String((err as Error).message) });
    }
  }
  throw lastErr instanceof Error ? lastErr : new WebhookError(String(lastErr));
}
