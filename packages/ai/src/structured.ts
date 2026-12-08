// Structured output: a zod schema → the strict JSON Schema both vendors accept, then the reply parsed and
// validated, with one repair round when it doesn't fit.

import { z } from "zod";
import { AiError, type AiConnection, type AiRequest } from "./types";
import { collectText, type StreamOptions } from "./client";

/** Keywords strict mode rejects or ignores. zod still checks them after parsing. */
const DROPPED = new Set(["$schema", "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems", "pattern", "format", "default"]);

function strip(node: unknown, path: string): unknown {
  if (Array.isArray(node)) return node.map((n, i) => strip(n, `${path}[${i}]`));
  if (!node || typeof node !== "object") return node;
  const obj = node as Record<string, unknown>;
  if (obj.type === "object" && obj.properties) {
    const required = new Set((obj.required as string[] | undefined) ?? []);
    const missing = Object.keys(obj.properties).filter((k) => !required.has(k));
    // Strict mode needs every property required: use .nullable(), not .optional().
    if (missing.length) throw new Error(`structured output schema: ${path} has optional ${missing.join(", ")}`);
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (DROPPED.has(k)) continue;
    // Under "properties" the keys are field names (a field may be called "format"): keep them all.
    out[k] = k === "properties" && v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).map(([name, sub]) => [name, strip(sub, `${path}.${name}`)]))
      : strip(v, `${path}.${k}`);
  }
  return out;
}

/** The JSON Schema to send for a zod object schema, in the subset OpenAI's strict mode and Anthropic's tools both take. */
export function strictSchema(schema: z.ZodType): Record<string, unknown> {
  return strip(z.toJSONSchema(schema, { io: "output" }), "$") as Record<string, unknown>;
}

/** A reply's JSON, tolerating a ```json fence or words around the object. Undefined when there's none. */
export function parseJsonReply(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) return undefined;
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return undefined;
    }
  }
}

function problems(error: z.ZodError): string {
  return error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
}

/**
 * Run a request whose reply must match `schema`. The first reply that doesn't parse or validate gets one repair
 * round (the reply and what was wrong with it); a second failure is AiError "bad-output".
 */
export async function runJson<T>(conn: AiConnection, req: Omit<AiRequest, "json">, name: string, schema: z.ZodType<T>, opts: StreamOptions): Promise<T> {
  const json = { name, schema: strictSchema(schema) };
  let request: AiRequest = { ...req, json };
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await collectText(conn, request, opts);
    const value = parseJsonReply(text);
    const result = value === undefined ? null : schema.safeParse(value);
    if (result?.success) return result.data;
    const why = result ? problems(result.error) : "it wasn't JSON";
    request = {
      ...request,
      messages: [
        ...req.messages,
        { role: "assistant", content: text.slice(0, 20_000) || "(empty)" },
        { role: "user", content: `That reply didn't match the required shape (${why}). Reply again with only the corrected JSON.` },
      ],
    };
  }
  throw new AiError("bad-output", "The model's answer wasn't in the expected shape");
}
