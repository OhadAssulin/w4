// Webhook agents: W4 holds the keys and the Matrix session; the agent's
// own server only sees JSON turns. Shared-state host tools are answered by
// the SDK; everything else is forwarded.
import { isTemplateName } from "@w4/app-kit";
import type { InternalAgent } from "@w4/events";
import { errorResult, errorText, type Agent, type AppCallContext, type AppChange, type HistoryEntry, type Logger, type MessageContext, type RoomHandle, type RoomInfo } from "@w4/agent-sdk";
import { postWebhook, type PostOptions } from "./client.js";
import type { WebhookPayload, WebhookResponse } from "./protocol.js";

interface EventInfo {
  sender: string;
  senderName: string;
  body: string;
  eventId: string;
  ts: number;
}

/** Pure: assemble the payload for one webhook call. */
export function buildPayload(
  type: WebhookPayload["type"],
  agent: { id: string; mxid: string },
  room: RoomInfo,
  event: EventInfo,
  history: HistoryEntry[],
  extra: Pick<WebhookPayload, "appCall" | "appState" | "approval" | "installation" | "refs" | "ability"> = {},
): WebhookPayload {
  return {
    type,
    agent,
    room: { id: room.id, name: room.name, members: room.members.map((m) => ({ userId: m.userId, displayName: m.displayName, isAgent: m.isAgent })) },
    event,
    history: history.map((h) => ({ sender: h.sender, senderName: h.senderName, body: h.body, ts: h.ts })),
    ...extra,
  };
}

export class WebhookRuntime {
  private readonly url: string;

  constructor(
    private readonly record: InternalAgent,
    private readonly log: Logger,
    private readonly postOpts: PostOptions = {},
  ) {
    if (record.runtime.type !== "webhook") throw new Error(`${record.id} is not a webhook agent`);
    if (!record.webhookSecret) throw new Error(`webhook agent ${record.id} has no signing secret`);
    this.url = record.runtime.url;
  }

  private get agentRef() {
    return { id: this.record.id, mxid: this.record.mxid };
  }

  private agent: Agent | null = null;

  attach(agent: Agent): void {
    this.agent = agent;
    // The listing's abilities, so a message that invokes one arrives with ctx.ability.
    for (const a of this.record.abilities ?? []) agent.ability({ name: a.name, description: a.description, ...(a.hint ? { hint: a.hint } : {}), ...(a.pricing ? { pricing: a.pricing } : {}) });
    agent.onMessage((ctx) => ctx.withTyping(() => this.message(ctx)));
    agent.onAppCall((ctx) => this.appCall(ctx));
    agent.onJoin(async (ctx) => {
      const who = ctx.inviter;
      await this.call(ctx, "joined", { sender: who?.userId ?? "", senderName: who?.displayName ?? "", body: "", eventId: "", ts: Date.now() });
    });
    agent.onApproval(async (ctx) => {
      await this.call(
        ctx,
        "approval",
        { sender: ctx.outcome.by ?? "", senderName: ctx.outcome.by ?? "", body: ctx.outcome.status, eventId: ctx.outcome.responseEventId ?? "", ts: Date.now() },
        { approval: { requestId: ctx.outcome.requestId, status: ctx.outcome.status, note: ctx.outcome.note } },
      );
    });
  }

  private async message(ctx: MessageContext): Promise<void> {
    const apps = await ctx.referencedApps().catch(() => []);
    await this.call(
      ctx,
      "message",
      { sender: ctx.sender.userId, senderName: ctx.sender.displayName, body: ctx.text, eventId: ctx.event.eventId, ts: ctx.event.ts },
      { refs: { apps }, ability: ctx.ability ? { name: ctx.ability.name, text: ctx.ability.text } : null },
    );
  }

  private async appState(handle: RoomHandle): Promise<WebhookPayload["appState"]> {
    const out: NonNullable<WebhookPayload["appState"]> = {};
    for (const a of handle.openApps().slice(0, 5)) out[a.appEventId] = { version: a.version, state: a.state };
    return out;
  }

  private async appCall(ctx: AppCallContext) {
    const res = await this.call(
      ctx,
      "app_call",
      { sender: ctx.sender.userId, senderName: ctx.sender.displayName, body: "", eventId: ctx.call.callId, ts: Date.now() },
      { appCall: { appEventId: ctx.call.appEventId, name: ctx.call.name, arguments: ctx.call.arguments } },
      ctx.call.appEventId,
    );
    if (!res) return errorResult(`${this.record.name} is unavailable right now.`);
    if (res.appResult) return { content: res.appResult.content ?? [], structuredContent: res.appResult.structuredContent, isError: res.appResult.isError };
    return { content: [{ type: "text", text: "ok" }] };
  }

  /** Call the webhook and apply its response. Returns null if the call failed. */
  private async call(
    handle: RoomHandle,
    type: WebhookPayload["type"],
    event: EventInfo,
    extra: Pick<WebhookPayload, "appCall" | "approval" | "refs" | "ability"> = {},
    targetApp?: string,
  ): Promise<WebhookResponse | null> {
    const [room, history] = await Promise.all([handle.info(), handle.history(20)]);
    const installation = event.sender && this.agent ? await this.agent.installation(event.sender).catch(() => undefined) : undefined;
    const payload = buildPayload(type, this.agentRef, room, event, history, {
      ...extra,
      appState: await this.appState(handle),
      ...(installation !== undefined ? { installation } : {}),
    });
    let res: WebhookResponse;
    try {
      res = await postWebhook(this.url, this.record.webhookSecret!, payload, { log: this.log, ...this.postOpts });
    } catch (err) {
      this.log.warn("webhook call failed", { type, room: room.id, error: errorText(err) });
      if (type === "message") await handle.reply(`${this.record.name} isn't responding right now. Please try again later.`, { notice: true }).catch(() => undefined);
      return null;
    }
    await this.apply(handle, res, targetApp, event.sender || undefined);
    return res;
  }

  private async apply(handle: RoomHandle, res: WebhookResponse, targetApp?: string, by?: string): Promise<void> {
    for (const m of res.messages) await handle.reply(m.text, { suggestions: m.suggestions });
    for (const app of res.apps) {
      try {
        if (app.template && isTemplateName(app.template)) {
          await handle.sendApp({ template: app.template, data: app.data, title: app.title, summary: app.summary, icon: app.icon });
        } else if (app.html) {
          await handle.sendApp({ html: app.html, state: app.state, title: app.title, summary: app.summary, icon: app.icon });
        }
      } catch (err) {
        this.log.warn("webhook app rejected", { title: app.title, error: errorText(err) });
      }
    }
    if (res.appState) {
      const id = res.appState.appEventId ?? targetApp ?? handle.openApps()[0]?.appEventId;
      if (id) await handle.updateApp(id, res.appState.patch, { description: res.appState.description });
    }
    for (const r of res.revisions) {
      try {
        await handle.reviseApp(r.appEventId, revisionChange(r, by));
      } catch (err) {
        this.log.warn("webhook app change rejected", { appEventId: r.appEventId, error: errorText(err) });
      }
    }
  }
}

/** Pure: a webhook response's revision as the SDK's AppChange (an unknown template is left out). */
export function revisionChange(r: WebhookResponse["revisions"][number], by?: string): AppChange {
  return {
    note: r.note,
    ...(by ? { by } : {}),
    ...(r.html !== undefined ? { html: r.html } : {}),
    ...(r.template && isTemplateName(r.template) ? { template: r.template } : {}),
    ...(r.data !== undefined ? { data: r.data } : {}),
    ...(r.title ? { title: r.title } : {}),
    ...(r.summary ? { summary: r.summary } : {}),
    ...(r.icon ? { icon: r.icon } : {}),
    ...(r.state?.replace ? { state: { replace: r.state.replace } } : r.state?.patch ? { state: { patch: r.state.patch } } : {}),
  };
}
