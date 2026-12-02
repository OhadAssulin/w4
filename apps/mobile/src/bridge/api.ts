// Web4 API calls straight from the web view (the API allows the app's origin),
// and the social event stream (Server-Sent Events) with reconnects.
import type { ApiRequest, ApiResponse } from "../../../desktop/src/shared/ipc";

export function apiClient(base: string) {
  const listeners = new Set<(json: string) => void>();
  let abort: AbortController | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function request(req: ApiRequest): Promise<ApiResponse> {
    const hasBody = req.body !== undefined && req.method !== "GET";
    try {
      const res = await fetch(`${base}${req.path}`, {
        method: req.method,
        headers: { ...(hasBody ? { "Content-Type": "application/json" } : {}), ...(req.token ? { Authorization: `Bearer ${req.token}` } : {}) },
        body: hasBody ? JSON.stringify(req.body) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
      return { status: res.status, text: await res.text() };
    } catch {
      return { status: 0, text: "" };
    }
  }

  async function run(token: string, ctrl: AbortController, attempt: number): Promise<void> {
    try {
      const res = await fetch(`${base}/events?access_token=${encodeURIComponent(token)}`, { headers: { Accept: "text/event-stream" }, signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
      attempt = 0;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const data = block
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trimStart())
            .join("\n");
          if (data) for (const cb of listeners) cb(data);
        }
      }
      throw new Error("events stream ended");
    } catch {
      if (ctrl.signal.aborted) return;
      retry = setTimeout(() => void run(token, ctrl, attempt + 1), Math.min(60_000, 2_000 * 2 ** attempt));
    }
  }

  return {
    request,
    openEvents(token: string) {
      clearTimeout(retry);
      abort?.abort();
      abort = new AbortController();
      void run(token, abort, 0);
    },
    closeEvents() {
      clearTimeout(retry);
      abort?.abort();
      abort = null;
    },
    onEvent(cb: (json: string) => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
