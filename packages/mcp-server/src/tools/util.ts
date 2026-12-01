// Small helpers for MCP tool results.
type TextResult = { content: { type: "text"; text: string }[]; isError?: boolean };

export function json(value: unknown): TextResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

/** Turn thrown errors into readable tool errors instead of protocol failures. */
export function safely<A>(fn: (args: A) => Promise<TextResult>): (args: A) => Promise<TextResult> {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  };
}
