// Context objects handed to agent handlers.
import type { AgentInstallation, AppCall, ConvertRequest, MessageRefs, ToolResult } from "@w4/events";
import type { InvokedAbility } from "./abilities.js";
import { viewRefApps, type AppView } from "./room/app-changes.js";
import type { AgentCore } from "./core.js";
import { RoomHandle } from "./room/handle.js";
import type { Relation } from "./room/content.js";
import type { AppInput, AppStateSnapshot, ApprovalOutcome, HistoryEntry, Member, RoomInfo, SentApp } from "./types.js";
import type { PendingApproval } from "./mandates/approvals.js";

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
