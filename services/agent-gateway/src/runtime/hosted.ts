// Hosted agents: a manifest (persona + model + capabilities) becomes a
// running agent. Messages, app requests and approval answers each run one
// LLM turn with the room's context.
import { HOST_TOOLS, type InternalAgent } from "@w4/events";
import { describeRefApps, errorResult, errorText, type Agent, type AppCallContext, type AppView, type Logger, type MessageContext, type RoomHandle } from "@w4/agent-sdk";
import type { ProviderRegistry } from "../llm/index.js";
import type { CapabilityRegistry } from "../capabilities/registry.js";
import { buildSystemPrompt } from "./prompt.js";
import { renderTurnContext, type Trigger } from "./context.js";
import { routeTurn } from "./router.js";
import { buildToolset, type TurnEnv } from "./tools.js";
import { runTurn, type TurnResult } from "./turn.js";
import type { Route } from "./router.js";

/** Messages an ability turn reads unless its settings say otherwise (a general turn reads 40). */
export const ABILITY_HISTORY = 10;
const GENERAL_HISTORY = 40;

export interface HostedDeps {
  providers: ProviderRegistry;
  capabilities: CapabilityRegistry;
  defaultModel: string;
  fastModel: string;
  log: Logger;
}

type Hosted = Extract<InternalAgent["runtime"], { type: "hosted" }>;

export class HostedRuntime {
  private readonly system: string[];
  private readonly runtime: Hosted;

  constructor(
    private readonly record: InternalAgent,
    private readonly deps: HostedDeps,
  ) {
    if (record.runtime.type !== "hosted") throw new Error(`${record.id} is not a hosted agent`);
    this.runtime = record.runtime;
    this.system = buildSystemPrompt({
      agentName: record.name,
      persona: this.runtime.systemPrompt,
      generativeApps: this.runtime.generativeApps,
      scopes: record.scopes,
    });
  }

  private agent: Agent | null = null;

  attach(agent: Agent): void {
    this.agent = agent;
    // The listing's abilities, so messages that invoke one arrive with ctx.ability (the listing already has them).
    for (const a of this.record.abilities ?? []) agent.ability({ name: a.name, description: a.description, ...(a.hint ? { hint: a.hint } : {}), ...(a.pricing ? { pricing: a.pricing } : {}) });
    agent.onMessage((ctx) => this.onMessage(ctx));
    agent.onAppCall((ctx) => this.onAppCall(ctx));
    agent.onApproval(async (ctx) => {
      const sender = await ctx.info().then((r) => r.members.find((m) => m.userId === ctx.outcome.by));
      await this.turn(ctx, {
        kind: "approval",
        approverName: sender?.displayName ?? ctx.outcome.by ?? "Someone",
        title: ctx.request.title ?? ctx.request.kind,
        status: ctx.outcome.status,
        note: ctx.outcome.note,
        mandateId: ctx.request.mandateId,
      });
    });
  }

  private async onMessage(ctx: MessageContext): Promise<void> {
    const a = ctx.ability;
    const ability = a ? { name: a.name, description: a.description, ...(this.runtime.abilities?.[a.name]?.instructions ? { instructions: this.runtime.abilities[a.name]!.instructions } : {}) } : undefined;
    await ctx.withTyping(async () => {
      const refApps = await ctx.referencedApps().catch(() => [] as AppView[]);
      await this.turn(
        ctx,
        {
          kind: "message",
          senderName: ctx.sender.displayName,
          senderId: ctx.sender.userId,
          text: a ? a.text : ctx.text,
          addressed: ctx.mentionsMe || ctx.isReplyToMe || ctx.room.isDirect,
          eventId: ctx.event.eventId,
          ...(ability ? { ability } : {}),
        },
        refApps,
      );
    });
  }

  private async onAppCall(ctx: AppCallContext) {
    // Answers someone sent from a form (w4_submit): saved in the app by the SDK, and already answered.
    if (ctx.name === HOST_TOOLS.SUBMIT) {
      await ctx.withTyping(() =>
        this.turn(ctx, {
          kind: "app_call",
          senderName: ctx.sender.displayName,
          senderId: ctx.sender.userId,
          appTitle: ctx.app?.title ?? "App",
          appEventId: ctx.call.appEventId,
          prompt: submitPrompt(ctx.sender.userId, ctx.arguments),
        }),
      );
      return undefined;
    }
    // Standard MCP Apps: tool calls from an MCP server's app go back to that server.
    if (ctx.app?.capabilityId) {
      const cap = await this.deps.capabilities.get(ctx.app.capabilityId);
      if (!cap) return errorResult("That capability is no longer available.");
      return cap.callTool(ctx.name, ctx.arguments);
    }
    if (ctx.name !== HOST_TOOLS.ASK_AGENT) return errorResult(`${this.record.name} doesn't handle "${ctx.name}".`);
    const prompt = typeof ctx.arguments.prompt === "string" ? ctx.arguments.prompt : JSON.stringify(ctx.arguments);
    await ctx.respond({ content: [{ type: "text", text: `${this.record.name} is on it.` }] });
    await ctx.withTyping(() =>
      this.turn(ctx, {
        kind: "app_call",
        senderName: ctx.sender.displayName,
        senderId: ctx.sender.userId,
        appTitle: ctx.app?.title ?? "App",
        appEventId: ctx.call.appEventId,
        prompt,
        context: ctx.arguments.context,
      }),
    );
    return undefined;
  }

  /** Apps this agent posted here: the local cache plus app cards found in history. */
  private async openApps(handle: RoomHandle, historyAppIds: string[]) {
    const known = new Map(handle.openApps().map((a) => [a.appEventId, a]));
    // Fetched together, added in history order (ties in the sort below keep it).
    const missing = historyAppIds.slice(-3).filter((id) => !known.has(id));
    const snaps = await Promise.all(missing.map((id) => handle.getAppState(id).catch(() => null)));
    missing.forEach((id, i) => {
      const snap = snaps[i];
      if (snap) known.set(id, snap);
    });
    return [...known.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  }

  /** Which model, effort and length: the router's choice, or an ability's own model. */
  private route(trigger: Trigger, openApps: number): Route {
    const route = routeTurn({ trigger, openApps, manifestModel: this.runtime.model, defaultModel: this.deps.defaultModel, fastModel: this.deps.fastModel });
    const model = trigger.kind === "message" && trigger.ability ? this.runtime.abilities?.[trigger.ability.name]?.model : undefined;
    return model ? { ...route, model, reason: `ability ${trigger.kind === "message" ? trigger.ability?.name : ""} model` } : route;
  }

  async turn(handle: RoomHandle, trigger: Trigger, refApps: AppView[] = []): Promise<void> {
    const log = this.deps.log.child({ room: handle.roomId });
    const started = Date.now();
    const ability = trigger.kind === "message" ? trigger.ability : undefined;
    // The context's reads are independent: the sender's install starts now, the rest once the room is known.
    const senderId = trigger.kind === "approval" ? null : trigger.senderId;
    const installing = senderId && this.agent ? this.agent.installation(senderId).catch(() => null) : null;
    const historyLength = ability ? (this.runtime.abilities?.[ability.name]?.history ?? ABILITY_HISTORY) : GENERAL_HISTORY;
    const [room, history] = await Promise.all([handle.info(), handle.history(historyLength)]);
    const [apps, mandates, capabilities] = await Promise.all([
      // An ability turn sees only the apps the message names.
      ability ? [] : this.openApps(handle, history.filter((h) => h.kind === "app" && h.isMe).map((h) => h.eventId)),
      this.record.scopes.includes("spend") ? handle.mandates().catch(() => []) : null,
      this.deps.capabilities.resolve([...this.runtime.capabilities, ...room.capabilities]),
    ]);
    const route = this.route(trigger, apps.length);
    const { provider, model, providerName } = this.deps.providers.resolve(route.model);
    const env: TurnEnv = {
      handle,
      scopes: this.record.scopes,
      generativeApps: this.runtime.generativeApps,
      capabilities,
      providerName,
      log,
      streams: new Map(),
      stats: { replies: 0, apps: 0 },
    };
    const installation = await installing;
    const prompt = renderTurnContext({
      installation,
      fields: this.record.config,
      agentName: this.record.name,
      agentId: this.record.id,
      room,
      history,
      apps,
      mandates,
      capabilities: capabilities.map((c) => {
        const note = c.availability?.(providerName).note;
        return { id: c.id, name: c.manifest.name, tagline: note ? `${c.manifest.tagline} (${note})` : c.manifest.tagline };
      }),
      trigger,
      refApps: describeRefApps(refApps, Object.fromEntries(room.members.map((m) => [m.userId, m.displayName]))),
    });
    try {
      const toolset = await buildToolset(env);
      const result = await runTurn({ provider, model, effort: route.effort, maxTokens: route.maxTokens, system: this.system, prompt, toolset, env });
      log.info("turn done", {
        trigger: trigger.kind,
        model: route.model,
        route: route.reason,
        ms: Date.now() - started,
        steps: result.iterations,
        replies: env.stats.replies,
        apps: env.stats.apps,
        in: result.usage.inputTokens,
        out: result.usage.outputTokens,
        cached: result.usage.cacheReadTokens,
      });
      this.report(handle, trigger, route, result, started, env.firstWordAt);
    } catch (err) {
      log.error("turn failed", { trigger: trigger.kind, model: route.model, error: errorText(err) });
      if (trigger.kind !== "approval" && !env.stats.replies) {
        await handle.reply("Sorry, I couldn't finish that just now. Please try again in a moment.").catch(() => undefined);
      }
    }
  }

  /** What the turn cost, for the agent's turns.jsonl (hosted agents report tokens; they don't price them). */
  private report(handle: RoomHandle, trigger: Trigger, route: Route, result: TurnResult, started: number, firstWordAt?: number): void {
    const ability = trigger.kind === "message" ? trigger.ability : undefined;
    this.agent?.reportTurn({
      trigger: trigger.kind,
      ...(ability ? { ability: ability.name } : {}),
      mode: ability ? "directed" : "general",
      roomId: handle.roomId,
      ...(trigger.kind === "message" && trigger.eventId ? { eventId: trigger.eventId } : {}),
      model: route.model,
      inputTokens: result.usage.inputTokens,
      cacheReadTokens: result.usage.cacheReadTokens,
      cacheWriteTokens: result.usage.cacheWriteTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: 0,
      modelCalls: result.iterations,
      firstWordMs: firstWordAt ? firstWordAt - started : null,
      doneMs: Date.now() - started,
    });
  }
}

/** Pure: a form's answers (w4_submit) as the turn's request. */
export function submitPrompt(userId: string, args: Record<string, unknown>): string {
  const answers = typeof args.summary === "string" && args.summary ? args.summary : JSON.stringify(args.values ?? {});
  return [
    `They sent their answers${typeof args.form === "string" ? ` to the form "${args.form}"` : ""}:`,
    answers,
    `Values by question id: ${JSON.stringify(args.values ?? {}).slice(0, 3000)}`,
    `Answer them in the chat, or in the app with update_app and the patch { "results": { "${userId}": { "title": …, "text": …, "items": [{ "label": …, "score": 0-100, "note": … }] } } } (it shows in their copy). If the form asked where they want the answer, do what they chose.`,
  ].join("\n");
}
