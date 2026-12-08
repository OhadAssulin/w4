// The shapes App AI's pieces share: the desktop main process, the phone bridge and the UI.

/** Who makes the model: GPT (OpenAI) or Claude (Anthropic). */
export type Vendor = "gpt" | "claude";

export const FAMILIES = {
  gpt: ["sol", "astra", "luna", "terra"],
  claude: ["sonnet", "opus", "haiku", "fable"],
} as const satisfies Record<Vendor, readonly string[]>;

export type GptFamily = (typeof FAMILIES.gpt)[number];
export type ClaudeFamily = (typeof FAMILIES.claude)[number];
export type Family = GptFamily | ClaudeFamily;

/** A model the active connection serves, after parsing and deduping. */
export interface CatalogModel {
  vendor: Vendor;
  family: Family;
  /** "5.5", "6.2", "5": numeric parts joined by dots. */
  version: string;
  /** The id to send (an alias on LiteLLM, the vendor's own id on a direct API). */
  id: string;
  /** Context window in tokens, when known. */
  window: number | null;
}

/** What you picked. The model id is resolved per connection, so the same choice works through LiteLLM or a key. */
export interface ModelChoice {
  vendor: Vendor;
  family: Family;
  /** A version ("5.5"), or "latest" to resolve the newest at call time. */
  version: string;
}

/** Every switchable feature. The gate (`can(feature)`) checks one of these. */
export const AI_FEATURES = ["summaries", "catch-up", "translate", "explain", "rewrite", "draft-reply", "action-items"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/**
 * How a request reaches a model. Only the main process (desktop) or the bridge (phones) holds one:
 * the key is never part of the UI's state.
 */
export interface AiConnection {
  /** "litellm": this device's proxy (chat completions); "openai" and "anthropic": an API key. */
  kind: "litellm" | "openai" | "anthropic";
  /** No trailing slash, no /v1: "https://api.openai.com". */
  baseUrl: string;
  key: string;
}

/** One message of a request. `cache` marks a long prefix (a transcript) worth caching for follow-ups. */
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  cache?: boolean;
}

/** A request, vendor-neutral. The adapters turn it into each API's body. */
export interface AiRequest {
  model: string;
  vendor: Vendor;
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  /** Structured output: the reply must be JSON matching this schema (already in the strict subset). */
  json?: { name: string; schema: Record<string, unknown> };
}

/** What a running request reports, keyed by the caller's request id. */
export type AiEvent =
  | { id: string; type: "delta"; text: string }
  /** A text task's final text (it can differ from the deltas: a rewrite loses wrapping quotes). */
  | { id: string; type: "text"; text: string }
  | { id: string; type: "progress"; done: number; of: number }
  | { id: string; type: "json"; value: unknown }
  | { id: string; type: "done" }
  | { id: string; type: "error"; code: AiErrorCode; message: string };

/**
 * auth: the key or token was rejected; rate: too many requests; server: the provider failed (worth one retry);
 * request: the provider refused this request (too long, bad parameters); network: unreachable or went quiet;
 * bad-output: the reply wasn't usable; aborted: cancelled; no-model / off: nothing to run on.
 */
export type AiErrorCode = "auth" | "rate" | "server" | "request" | "network" | "bad-output" | "aborted" | "no-model" | "off";

/** A failure the UI can explain. `message` never holds prompt text. */
export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly status: number | undefined;
  /** How long the server asked to wait before retrying (a 429's Retry-After). */
  readonly retryAfterMs: number | undefined;
  constructor(code: AiErrorCode, message: string, status?: number, retryAfterMs?: number) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** The fetch the adapters use: Electron's `net.fetch` in main, the web view's `fetch` on phones. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
