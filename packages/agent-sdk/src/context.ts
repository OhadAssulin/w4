// Context objects handed to agent handlers.
import { SubmitResult, type AgentInstallation, type AppCall, type ConvertRequest, type MessageRefs, type Submission, type SubmitValue, type ToolResult } from "@w4/events";
import type { z } from "zod";
import type { InvokedAbility } from "./abilities.js";
import { viewRefApps, type AppView } from "./room/app-changes.js";
import type { AgentCore } from "./core.js";
import { RoomHandle } from "./room/handle.js";
import type { Relation } from "./room/content.js";
import type { AppInput, AppStateSnapshot, ApprovalOutcome, HistoryEntry, Member, RoomInfo, SentApp } from "./types.js";
import type { PendingApproval } from "./mandates/approvals.js";
import { putPersonal } from "./apps/personal.js";

export interface IncomingEvent {
  eventId: string;
  type: string;
  ts: number;
  content: Record<string, unknown>;
}

/** What a message refers to with @ besides people (w4.refs), and the ability of this agent's it invoked. */
export interface MessageExtras {
  refs?: MessageRefs | null;
  ability?: InvokedAbility | null;
}

/** A message in a room the agent is in. */
export class MessageContext extends RoomHandle {
  /** The apps and ability it refers to with @ (null: none). */
  readonly refs: MessageRefs | null;
  /** One of this agent's abilities, if the message invoked it ("@Noa:shortlist …"). */
  readonly ability: InvokedAbility | null;
  private refApps: Promise<AppView[]> | null = null;

  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly sender: Member,
    readonly text: string,
    readonly event: IncomingEvent,
    readonly mentionsMe: boolean,
    readonly isReplyToMe: boolean,
    /** What the platform rules say (direct room, mention, reply, active mode). */
    readonly shouldRespond: boolean,
    relation: Relation,
    extras: MessageExtras = {},
  ) {
    super(core, room.id, relation);
    this.refs = extras.refs ?? null;
    this.ability = extras.ability ?? null;
  }

  /** The apps the message refers to with @, read once: yours with their template data or HTML, others' state. */
  referencedApps(): Promise<AppView[]> {
    this.refApps ??= this.refs?.apps.length ? viewRefApps(this.core, this.roomId, this.refs.apps) : Promise.resolve([]);
    return this.refApps;
  }

  /** The sender's install of this agent (their plan and the settings they chose), or null if they haven't added it. */
  installation(): Promise<AgentInstallation | null> {
    return this.core.platform.installation(this.sender.userId);
  }

  /** React to the message you're answering with an emoji. */
  reactToMessage(emoji: string): Promise<string> {
    return this.react(this.event.eventId, emoji);
  }

  /** Reply quoting the triggering message. */
  quoteReply(text: string, opts: Parameters<RoomHandle["reply"]>[1] = {}): Promise<string> {
    return this.reply(text, { ...opts, quote: true });
  }
}

export type AppCallResult = ToolResult | string | Record<string, unknown> | void | undefined;

/** An app (iframe) called a tool on this agent via w4.app.call. */
export class AppCallContext extends RoomHandle {
  private responded = false;

  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly sender: Member,
    readonly call: AppCall,
    /** The app's current shared state, if this agent owns it. */
    readonly app: AppStateSnapshot | null,
    private readonly send: (result: ToolResult) => Promise<void>,
  ) {
    super(core, room.id);
  }

  get name(): string {
    return this.call.name;
  }

  get arguments(): Record<string, unknown> {
    return this.call.arguments;
  }

  get hasResponded(): boolean {
    return this.responded;
  }

  /** Answer the caller now (e.g. "on it") and keep working afterwards. */
  async respond(result: AppCallResult): Promise<void> {
    if (this.responded) return;
    this.responded = true;
    await this.send(toToolResult(result));
  }
}

/**
 * Someone sent what they filled in inside one of this agent's apps (w4_submit).
 * It's already saved under the app's submissions[their user id]. Answer them in
 * the app (answerInApp: shown in their copy) or in the conversation (answerInChat).
 */
export class SubmitContext extends RoomHandle {
  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly sender: Member,
    readonly call: AppCall,
    readonly submission: Submission,
    /** The app's state with the submission in it (null: not an app this agent keeps). */
    readonly app: AppStateSnapshot | null,
  ) {
    super(core, room.id);
  }

  get appEventId(): string {
    return this.call.appEventId;
  }

  /** Input id → what they answered. */
  get values(): Record<string, SubmitValue> {
    return this.submission.values;
  }

  /** The answers as people read them ("Question: answer" lines), when the app wrote them. */
  get summary(): string | undefined {
    return this.submission.summary;
  }

  /** Which of the app's forms, when it has several. */
  get form(): string | undefined {
    return this.submission.form;
  }

  /** Shows the answer in the app, in their copy (results[their user id]). */
  async answerInApp(result: Omit<z.input<typeof SubmitResult>, "inChat" | "at">, opts: { description?: string } = {}): Promise<AppStateSnapshot> {
    return this.putResult(SubmitResult.parse({ ...result, at: Date.now() }), opts.description ?? `Answered ${this.sender.displayName}`);
  }

  /** Answers in the conversation, and tells the app the answer is there. */
  async answerInChat(text: string, opts: Parameters<RoomHandle["reply"]>[1] = {}): Promise<string> {
    const id = await this.reply(text, opts);
    await this.markAnsweredInChat();
    return id;
  }

  /** Tells the app the answer is in the conversation (when it went there some other way, e.g. streamed). */
  async markAnsweredInChat(): Promise<void> {
    await this.putResult({ inChat: true, at: Date.now() }, `Answered ${this.sender.displayName} in the chat`);
  }

  private async putResult(result: SubmitResult, description: string): Promise<AppStateSnapshot> {
    const snap = await putPersonal(this.core, this, this.appEventId, this.sender.userId, { results: result }, description);
    if (!snap) throw new Error(`Unknown app ${this.appEventId} (not posted by this agent in this room)`);
    return snap;
  }
}

export function toToolResult(result: AppCallResult): ToolResult {
  if (result === undefined || result === null) return { content: [{ type: "text", text: "ok" }] };
  if (typeof result === "string") return { content: [{ type: "text", text: result }] };
  if (Array.isArray((result as ToolResult).content)) return result as ToolResult;
  return { content: [], structuredContent: result as Record<string, unknown> };
}

/**
 * "Convert to inline UI": someone asked the agent to turn one of its own
 * messages (`target`, already checked to be the agent's) into a UI.
 */
export class ConvertContext extends RoomHandle {
  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly sender: Member,
    readonly request: ConvertRequest,
    /** The agent's message to turn into a UI. */
    readonly target: HistoryEntry,
  ) {
    super(core, room.id);
  }

  /** Post the UI that takes the message's place (inline in the conversation, unless the card says otherwise). */
  replaceWith(input: AppInput): Promise<SentApp> {
    const inline = "card" in input ? input : { ...input, displayMode: input.displayMode ?? ("inline" as const) };
    return this.sendApp(inline, { replaces: this.target.eventId });
  }
}

/** The agent just joined a room. */
export class JoinContext extends RoomHandle {
  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly inviter: Member | null,
  ) {
    super(core, room.id);
  }
}

/** A person answered an approval request (including ones from before a restart). */
export class ApprovalContext extends RoomHandle {
  constructor(
    core: AgentCore,
    roomId: string,
    readonly outcome: ApprovalOutcome,
    readonly request: PendingApproval,
  ) {
    super(core, roomId);
  }
}

/** Someone changed an app's shared state (after it was applied and broadcast). */
export class StateChangeContext extends RoomHandle {
  constructor(
    core: AgentCore,
    readonly room: RoomInfo,
    readonly sender: Member,
    readonly app: AppStateSnapshot,
    readonly patch: Record<string, unknown>,
    readonly description: string | undefined,
  ) {
    super(core, room.id);
  }
}
