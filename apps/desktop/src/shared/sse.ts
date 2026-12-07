// The W4 API's event stream (/events, server-sent events), read the same way by
// the desktop main process and phones.

/** One event's block (its lines, without the blank line that ends it) → its data: the "data:" lines joined ("" if none). */
export function sseData(block: string): string {
  return block
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trimStart())
    .join("\n");
}
