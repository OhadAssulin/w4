// Deterministic provider for tests and offline development ("mock:<anything>").
// By default it behaves like a sensible agent: replies, and creates a
// template app when the conversation asks to compare, plan or vote.
import { TEMPLATES } from "@w4/app-kit";
import type { ChatRequest, ChatResponse, LlmProvider, ToolCall } from "../types.js";
import { emptyUsage } from "../types.js";

export type MockScript = (req: ChatRequest, callIndex: number) => Partial<ChatResponse> | Promise<Partial<ChatResponse>>;

function lastUserText(req: ChatRequest): string {
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const m = req.messages[i]!;
    if (m.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    const text = m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
    if (text) return text;
    return ""; // tool results: the turn is done
  }
  return "";
}

/** The trigger line the context builder writes ("New message from X: ..."). */
function triggerText(prompt: string): string {
  const m = /<trigger>([\s\S]*?)<\/trigger>/.exec(prompt);
  return (m?.[1] ?? prompt).trim();
}

let seq = 0;
const call = (name: string, input: Record<string, unknown>): ToolCall => ({ id: `mock_${++seq}`, name, input });

export const defaultMockScript: MockScript = (req) => {
  const prompt = lastUserText(req);
  if (!prompt) return { text: "", stopReason: "end_turn" };
  const trigger = triggerText(prompt);
  const has = (name: string) => req.tools?.some((t) => t.name === name);
  if (/compare|options|shortlist|guitar|under \$|budget/i.test(trigger) && has("create_app")) {
    return {
      stopReason: "tool_use",
      toolCalls: [
        call("reply", { text: "I found a few good fits. I'll make us a quick comparison.", suggestions: ["Only show options under $1,000"] }),
        call("create_app", { template: "shortlist", data: TEMPLATES.shortlist.example as Record<string, unknown> }),
      ],
    };
  }
  if (/vote|poll|plan|when|where/i.test(trigger) && has("create_app")) {
    return {
      stopReason: "tool_use",
      toolCalls: [call("reply", { text: "Here's a quick vote so everyone can weigh in." }), call("create_app", { template: "poll", data: TEMPLATES.poll.example as Record<string, unknown> })],
    };
  }
  return { stopReason: "tool_use", toolCalls: [call("reply", { text: `Mock reply: ${trigger.slice(0, 120)}` })] };
};

export class MockProvider implements LlmProvider {
  readonly name = "mock";
  readonly requests: ChatRequest[] = [];

  constructor(private readonly script: MockScript = defaultMockScript) {}

  async chat(req: ChatRequest): Promise<ChatResponse> {
    // Snapshot: the caller keeps appending to the same messages array.
    this.requests.push({ ...req, messages: JSON.parse(JSON.stringify(req.messages)) as ChatRequest["messages"] });
    const out = await this.script(req, this.requests.length - 1);
    const toolCalls = out.toolCalls ?? [];
    for (const [i, c] of toolCalls.entries()) {
      const tool = req.tools?.find((t) => t.name === c.name);
      if (tool?.streamInput) req.onToolInputDelta?.(i, c.name, JSON.stringify(c.input));
    }
    return {
      text: out.text ?? "",
      toolCalls,
      stopReason: out.stopReason ?? (toolCalls.length ? "tool_use" : "end_turn"),
      usage: out.usage ?? emptyUsage(),
      model: req.model,
      refusal: out.refusal,
    };
  }
}
