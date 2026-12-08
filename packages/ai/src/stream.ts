// Server-sent events, read the same way by Electron main and the phones' web view: the W4 API's /events
// stream and the model APIs' streamed replies.

/** One event's block (its lines, without the blank line that ends it) → its data: the "data:" lines joined ("" if none). */
export function sseData(block: string): string {
  return block
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trimStart())
    .join("\n");
}

/** The block's "event:" name, if it has one. */
export function sseEventName(block: string): string | undefined {
  const line = block.split(/\r?\n/).find((l) => l.startsWith("event:"));
  return line?.slice(6).trim();
}

export interface SseEvent {
  event: string | undefined;
  data: string;
}

const BOUNDARY = /\r?\n\r?\n/;

/**
 * A response body → its events, as they arrive. It reads with `getReader()`, not `for await`, because the
 * phones' web views can't iterate a ReadableStream. Blocks with no data (comments, keep-alives) are skipped.
 * The signal is watched here too: not every fetch breaks a body that's already streaming when it's aborted.
 */
export async function* sseEvents(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const onAbort = () => void reader.cancel().catch(() => undefined);
  signal?.addEventListener("abort", onAbort, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      finished = done;
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      for (let m = BOUNDARY.exec(buffer); m; m = BOUNDARY.exec(buffer)) {
        const block = buffer.slice(0, m.index);
        buffer = buffer.slice(m.index + m[0].length);
        const data = sseData(block);
        if (data) yield { event: sseEventName(block), data };
      }
      if (done) break;
    }
    const data = sseData(buffer);
    if (data) yield { event: sseEventName(buffer), data };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    // The caller stopped early (a closed card): close the connection instead of leaving it open.
    if (!finished) void reader.cancel().catch(() => undefined);
    else reader.releaseLock();
  }
}
