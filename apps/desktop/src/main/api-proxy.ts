// Web4 API access for the UI. Requests are made here (main process) so the
// UI's strict origin needs no CORS allowance, and the social event stream
// (Server-Sent Events) is relayed over IPC.
import type { WebContents } from "electron";
import { z } from "zod";
import type { ApiRequest, ApiResponse } from "../shared/ipc";
import { IPC } from "../shared/ipc";

export const ApiRequestSchema = z.object({
  method: z.enum(["GET", "POST", "PATCH", "PUT", "DELETE"]),
  path: z.string().regex(/^\/[\w\-./%?=&:@!~*'()+,;]*$/).max(2048),
  body: z.unknown().optional(),
  token: z.string().max(4096).nullable().optional(),
});

export async function apiRequest(base: string, req: ApiRequest): Promise<ApiResponse> {
  const hasBody = req.body !== undefined && req.method !== "GET";
  const body = hasBody ? JSON.stringify(req.body) : undefined;
  if (body && body.length > 1_000_000) return { status: 413, text: JSON.stringify({ error: { message: "Request too large." } }) };
  try {
    const res = await fetch(`${base}${req.path}`, {
      method: req.method,
      headers: {
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(req.token ? { Authorization: `Bearer ${req.token}` } : {}),
      },
      body,
      signal: AbortSignal.timeout(30_000),
    });
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: "" };
  }
}

/** One SSE connection per window, reconnecting with backoff. */
export class SocialStream {
  private abort: AbortController | null = null;
  private retry: NodeJS.Timeout | undefined;

  constructor(
    private base: string,
    private target: WebContents,
  ) {}

  open(token: string): void {
    this.close();
    const ctrl = new AbortController();
    this.abort = ctrl;
    void this.run(token, ctrl, 0);
  }

  close(): void {
    clearTimeout(this.retry);
    this.abort?.abort();
    this.abort = null;
  }

  private async run(token: string, ctrl: AbortController, attempt: number): Promise<void> {
    try {
      const res = await fetch(`${this.base}/events?access_token=${encodeURIComponent(token)}`, {
        headers: { Accept: "text/event-stream" },
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
      attempt = 0;
      let buffer = "";
      const decoder = new TextDecoder();
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const data = block
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trimStart())
            .join("\n");
          if (data && !this.target.isDestroyed()) this.target.send(IPC.apiEvent, data);
        }
      }
      throw new Error("events stream ended");
    } catch {
      if (ctrl.signal.aborted) return;
      const wait = Math.min(60_000, 2_000 * 2 ** attempt);
      this.retry = setTimeout(() => void this.run(token, ctrl, attempt + 1), wait);
    }
  }
}
