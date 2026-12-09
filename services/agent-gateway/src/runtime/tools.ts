// The tools a hosted agent's model can call, and what they do.
import { z } from "zod";
import { TEMPLATES, TEMPLATE_NAMES, templateJsonSchema } from "@w4/app-kit";
import { ApprovalKind, MandatePeriod, type AgentScope } from "@w4/events";
import { appTools, errorText, layoutTools, SpendRejectedError, type Logger, type RoomHandle, type StreamingReply } from "@w4/agent-sdk";
import type { ServerToolSpec, ToolCall, ToolSpec } from "../llm/types.js";
import { TOOL_SEP, type Capability, type CapabilityTool } from "../capabilities/types.js";
import { postUiResourceApp } from "../capabilities/mcp-apps.js";

const ReplyArgs = z.object({
  text: z.string().min(1).max(8000).describe("The message, markdown ok. Concise."),
  suggestions: z.array(z.string().min(1).max(60)).max(3).optional().describe("Optional follow-ups people can tap, phrased as they'd say them."),
});

const CreateAppArgs = z.object({
  template: z.enum(TEMPLATE_NAMES).optional().describe("Preferred: a ready-made template. Give its `data`."),
  data: z.record(z.string(), z.unknown()).optional().describe("Template data, matching that template's schema below."),
  html: z.string().max(60_000).optional().describe("Custom app body HTML (+ <style>/<script>) when no template fits."),
  state: z.record(z.string(), z.unknown()).optional().describe("Initial shared state for a custom html app."),
  title: z.string().max(60).optional().describe("App card title (templates derive one from data)."),
  summary: z.string().max(160).optional().describe("One line under the title on the card."),
  icon: z.string().max(40).optional().describe("Lucide icon name, e.g. guitar, calendar, newspaper, vote."),
});

const UpdateAppArgs = z.object({
  appEventId: z.string().describe("appEventId of one of your open apps."),
  patch: z.record(z.string(), z.unknown()).describe("JSON merge patch: objects merge, null deletes a key, arrays replace."),
  description: z.string().max(140).optional().describe("Short note shown in the app's activity, e.g. 'Added two lighter guitars'."),
  replace: z.boolean().optional().describe("Replace the whole state instead of merging."),
});

const Amount = z.number().nonnegative().describe("Major units, e.g. 20 or 4.5 (USD dollars).");

const ProposeMandateArgs = z.object({
  owner: z.string().describe("User id of the person whose money it is (they approve)."),
  title: z.string().max(80),
  limit: Amount,
  currency: z.string().length(3).default("USD"),
  period: MandatePeriod.default("month"),
  rules: z.array(z.string().max(160)).max(8).default([]).describe("Plain-language rules, e.g. 'No new subscriptions'."),
  perPurchaseLimit: Amount.optional().describe("Above this, you must ask before each purchase."),
});

const RequestApprovalArgs = z.object({
  approver: z.string().describe("User id who must approve."),
  kind: ApprovalKind.exclude(["mandate"]),
  title: z.string().max(80),
  description: z.string().max(400).default(""),
  amount: Amount.optional(),
  currency: z.string().length(3).default("USD"),
  mandateId: z.string().optional(),
  details: z.array(z.object({ label: z.string().max(40), value: z.string().max(120) })).max(8).default([]),
});

const RecordSpendArgs = z.object({
  mandateId: z.string(),
  amount: Amount,
  description: z.string().max(200),
  merchant: z.string().max(80).optional(),
  approvalRequestId: z.string().optional().describe("When above the per-purchase limit: the approved request id."),
});

const schema = (s: z.ZodType) => {
  const json = z.toJSONSchema(s, { io: "input" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
};

const cents = (major: number) => Math.round(major * 100);

/** The room layout tools (from the SDK): every agent has them; the room decides whether it may use them. */
const LAYOUT_TOOLS = new Map(layoutTools().map((t) => [t.name, t]));
/** Reading and changing apps in place (from the SDK): get_app for everyone, revise_app for agents that post apps. */
const APP_TOOLS = new Map(appTools().map((t) => [t.name, t]));
const appToolEnabled = (name: string, scopes: AgentScope[]) => name !== "revise_app" || scopes.includes("post_apps");

export function templateCatalog(): string {
  return TEMPLATE_NAMES.map((name) => {
    const def = TEMPLATES[name];
    const json = templateJsonSchema(name);
    delete json.$schema;
    return `### template "${name}"\n${def.description}\ndata schema: ${JSON.stringify(json)}`;
  }).join("\n\n");
}

export interface ToolResultText {
  content: string;
  isError?: boolean;
}

export interface TurnEnv {
  handle: RoomHandle;
  scopes: AgentScope[];
  generativeApps: boolean;
  capabilities: Capability[];
  providerName: string;
  log: Logger;
  /** Streaming replies of the current model response, by tool-call index. */
  streams: Map<number, StreamingReply>;
  stats: { replies: number; apps: number };
  /** When people first saw text from this turn (ms), for its usage report. */
  firstWordAt?: number;
}

export interface Toolset {
  specs: ToolSpec[];
  serverTools: ServerToolSpec[];
  execute(call: ToolCall, index: number): Promise<ToolResultText>;
}

function zodMessage(err: z.ZodError): string {
  return err.issues
    .slice(0, 6)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

interface Builtin<A extends z.ZodType = z.ZodType> {
  args: A;
  /** Offered to the model only with these scopes (running one never checks them). */
  enabled: (scopes: AgentScope[]) => boolean;
  description: (env: TurnEnv) => string;
  streamInput?: true;
  run: (env: TurnEnv, a: z.output<A>, index: number) => Promise<ToolResultText>;
}

const builtin = <A extends z.ZodType>(b: Builtin<A>) => b as unknown as Builtin;
const always = () => true;
const withScope = (scope: AgentScope) => (scopes: AgentScope[]) => scopes.includes(scope);

/** The built-in tools, in the order the model sees them. Each one's input is checked against `args` before it runs. */
const BUILTINS = new Map<string, Builtin>([
  [
    "reply",
    builtin({
      args: ReplyArgs,
      enabled: always,
      description: () => "Post a message to the conversation. The only way people see what you say.",
      streamInput: true,
      run: async (env, a, index) => {
        const stream = env.streams.get(index);
        if (stream) await stream.finish(a.text, { suggestions: a.suggestions });
        else await env.handle.reply(a.text, { suggestions: a.suggestions });
        env.firstWordAt ??= Date.now();
        env.stats.replies++;
        return { content: "Posted." };
      },
    }),
  ],
  [
    "create_app",
    builtin({
      args: CreateAppArgs,
      enabled: withScope("post_apps"),
      description: (env) =>
        `Post an interactive app everyone in the room uses together. Use { template, data } (preferred, instant) or { html, state }${
          env.generativeApps ? "" : " (custom html is disabled for you: templates only)"
        }.\n\n${templateCatalog()}`,
      streamInput: true,
      run: createApp,
    }),
  ],
  [
    "update_app",
    builtin({
      args: UpdateAppArgs,
      enabled: withScope("post_apps"),
      description: () => "Change the shared state of one of your open apps (everyone sees it immediately).",
      run: async (env, a) => {
        const snap = await env.handle.updateApp(a.appEventId, a.patch, { description: a.description, replace: a.replace });
        return { content: `Updated to version ${snap.version}.` };
      },
    }),
  ],
  [
    "propose_mandate",
    builtin({
      args: ProposeMandateArgs,
      enabled: withScope("spend"),
      description: () => "Ask a person for a spending mandate (they get an approval card). Required before any spend.",
      run: proposeMandate,
    }),
  ],
  [
    "record_spend",
    builtin({
      args: RecordSpendArgs,
      enabled: withScope("spend"),
      description: () => "Record a purchase under an active mandate (v1: simulated, no money moves).",
      run: recordSpend,
    }),
  ],
  [
    "request_approval",
    builtin({
      args: RequestApprovalArgs,
      enabled: (scopes) => scopes.includes("request_approvals") || scopes.includes("spend"),
      description: () => "Ask a person to approve something (shows an approval card).",
      run: async (env, d) => {
        void env.handle
          .requestApproval({ approver: d.approver, kind: d.kind, title: d.title, description: d.description, mandateId: d.mandateId, details: d.details, ...(d.amount !== undefined ? { amount: { amount: cents(d.amount), currency: d.currency } } : {}) })
          .catch((err) => env.log.warn("approval request failed", { error: String(err) }));
        return { content: "Approval requested. The person sees an approval card; you'll get a new turn when they answer. Don't act on it before then." };
      },
    }),
  ],
]);

function builtinSpecs(env: TurnEnv): ToolSpec[] {
  const specs: ToolSpec[] = [];
  for (const [name, b] of BUILTINS) {
    if (!b.enabled(env.scopes)) continue;
    specs.push({ name, description: b.description(env), inputSchema: schema(b.args), ...(b.streamInput ? { streamInput: true } : {}) });
  }
  for (const t of LAYOUT_TOOLS.values()) specs.push({ name: t.name, description: t.description, inputSchema: schema(z.object(t.shape)) });
  for (const t of APP_TOOLS.values()) {
    if (appToolEnabled(t.name, env.scopes)) specs.push({ name: t.name, description: t.description, inputSchema: schema(z.object(t.shape)) });
  }
  return specs;
}

function llmToolName(capId: string, tool: string): string {
  return `${capId}${TOOL_SEP}${tool}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}

export async function buildToolset(env: TurnEnv): Promise<Toolset> {
  const specs = builtinSpecs(env);
  const serverTools: ServerToolSpec[] = [];
  const capTools = new Map<string, { cap: Capability; tool: CapabilityTool }>();
  const usable = env.capabilities.filter((cap) => !cap.availability || cap.availability(env.providerName).available);
  for (const cap of usable) serverTools.push(...(cap.serverTools?.(env.providerName) ?? []));
  // Each capability's tools at once (MCP round trips when its cache is cold), added in capability order.
  const lists = await Promise.all(
    usable.map(async (cap) => {
      try {
        return await cap.listTools();
      } catch (err) {
        env.log.warn("capability tools unavailable", { capability: cap.id, error: errorText(err) });
        return [];
      }
    }),
  );
  usable.forEach((cap, i) => {
    for (const tool of lists[i] ?? []) {
      const name = llmToolName(cap.id, tool.name);
      capTools.set(name, { cap, tool });
      specs.push({ name, description: `[${cap.manifest.name}] ${tool.description}`, inputSchema: tool.inputSchema });
    }
  });
  return { specs, serverTools, execute: (call, index) => execute(env, capTools, call, index) };
}

async function execute(env: TurnEnv, capTools: Map<string, { cap: Capability; tool: CapabilityTool }>, call: ToolCall, index: number): Promise<ToolResultText> {
  try {
    const b = BUILTINS.get(call.name);
    if (b) {
      const a = b.args.safeParse(call.input);
      if (!a.success) return { content: `Invalid ${call.name}: ${zodMessage(a.error)}`, isError: true };
      return await b.run(env, a.data, index);
    }
    const roomTool = LAYOUT_TOOLS.get(call.name) ?? (appToolEnabled(call.name, env.scopes) ? APP_TOOLS.get(call.name) : undefined);
    if (roomTool) return { content: await roomTool.run(env.handle, call.input) };
    const capTool = capTools.get(call.name);
    if (capTool) return await callCapability(env, capTool, call.input);
    return { content: `Unknown tool ${call.name}`, isError: true };
  } catch (err) {
    env.log.warn("tool failed", { tool: call.name, error: errorText(err) });
    return { content: `${call.name} failed: ${errorText(err)}`, isError: true };
  }
}

async function createApp(env: TurnEnv, d: z.output<typeof CreateAppArgs>): Promise<ToolResultText> {
  try {
    let sent;
    if (d.template) {
      if (!d.data) return { content: `Template "${d.template}" needs \`data\`.`, isError: true };
      sent = await env.handle.sendApp({ template: d.template, data: d.data, title: d.title, summary: d.summary, icon: d.icon });
    } else if (d.html) {
      if (!env.generativeApps) return { content: "Custom html apps are disabled for you; use a template.", isError: true };
      sent = await env.handle.sendApp({ html: d.html, state: d.state ?? {}, title: d.title ?? "App", summary: d.summary, icon: d.icon });
    } else {
      return { content: "Give either { template, data } or { html, state }.", isError: true };
    }
    env.stats.apps++;
    return { content: `App "${sent.title}" posted. appEventId=${sent.eventId}` };
  } catch (err) {
    if (err instanceof z.ZodError) return { content: `Template data doesn't match the schema: ${zodMessage(err)}`, isError: true };
    throw err;
  }
}

async function proposeMandate(env: TurnEnv, d: z.output<typeof ProposeMandateArgs>): Promise<ToolResultText> {
  const { mandate, approval } = await env.handle.proposeMandate({
    owner: d.owner,
    title: d.title,
    limit: cents(d.limit),
    currency: d.currency,
    period: d.period,
    rules: d.rules,
    ...(d.perPurchaseLimit !== undefined ? { perPurchaseLimit: cents(d.perPurchaseLimit) } : {}),
  });
  approval.catch((err) => env.log.warn("mandate approval failed", { error: String(err) }));
  return { content: `Mandate ${mandate.mandateId} proposed; ${d.owner} sees an approval card. You'll get a new turn when they answer. Don't spend before it's active.` };
}

async function recordSpend(env: TurnEnv, a: z.output<typeof RecordSpendArgs>): Promise<ToolResultText> {
  try {
    const spend = await env.handle.recordSpend({ ...a, amount: cents(a.amount) });
    return { content: `Recorded (simulated, no money moved): ${spend.spendId}.` };
  } catch (err) {
    if (err instanceof SpendRejectedError) return { content: `Not allowed: ${err.message}`, isError: true };
    throw err;
  }
}

async function callCapability(env: TurnEnv, ct: { cap: Capability; tool: CapabilityTool }, input: Record<string, unknown>): Promise<ToolResultText> {
  const result = await ct.cap.callTool(ct.tool.name, input, { provider: env.providerName });
  const text = result.content.map((c) => (typeof c.text === "string" ? c.text : JSON.stringify(c))).join("\n");
  const structured = result.structuredContent ? `\n${JSON.stringify(result.structuredContent).slice(0, 6000)}` : "";
  let note = "";
  if (!result.isError && ct.tool.uiResourceUri) {
    const posted = await postUiResourceApp(env.handle, ct.cap, ct.tool, input, result).catch((err) => {
      env.log.warn("could not post MCP app", { capability: ct.cap.id, error: String(err) });
      return null;
    });
    if (posted) {
      env.stats.apps++;
      note = `\n(The tool's interactive app "${posted.title}" was posted to the room: appEventId=${posted.eventId}.)`;
    }
  }
  return { content: `${text}${structured}${note}`.slice(0, 12_000) || "(empty result)", isError: result.isError };
}
