// Model-agnostic chat interface. Providers translate to their native APIs.

export type Effort = "low" | "medium" | "high";

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the tool input (type: "object"). */
  inputSchema: Record<string, unknown>;
  /** Stream this tool's input while it's generated (reply text, app HTML). */
  streamInput?: boolean;
}

/** A provider-native tool the provider executes itself (e.g. Anthropic web search). */
export interface ServerToolSpec {
  provider: string;
  definition: Record<string, unknown>;
}

export type ChatPart =
  | { type: "text"; text: string }
  | { type: "tool_call"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; id: string; content: string; isError?: boolean };

export type ChatMessage =
  | { role: "user"; content: string | ChatPart[] }
  | {
      role: "assistant";
      content: ChatPart[];
      /** Provider-native assistant content (thinking, server tool blocks) to replay unchanged. */
      native?: { provider: string; content: unknown };
    };

export type StopReason = "end_turn" | "tool_use" | "max_tokens" | "refusal" | "pause_turn" | "other";

export interface ChatRequest {
  model: string;
  /** System prompt blocks; the last one is marked cacheable. */
  system: string[];
  messages: ChatMessage[];
  tools?: ToolSpec[];
  serverTools?: ServerToolSpec[];
  maxTokens: number;
  effort?: Effort;
  /** Called with (toolCallIndex, toolName, accumulated partial JSON) while a streamInput tool is generated. */
  onToolInputDelta?: (index: number, name: string, partialJson: string) => void;
  /** Called while the provider runs one of its own tools (e.g. web search), with its partial input. */
  onServerTool?: (name: string, partialJson: string) => void;
  signal?: AbortSignal;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface ChatResponse {
  text: string;
  toolCalls: ToolCall[];
  stopReason: StopReason;
  usage: Usage;
  model: string;
  native?: { provider: string; content: unknown };
  /** Refusal category, when stopReason is "refusal". */
  refusal?: string | null;
}

export interface LlmProvider {
  readonly name: string;
  chat(req: ChatRequest): Promise<ChatResponse>;
}

export const emptyUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  };
}
