// The Agent: logs in, keeps an encrypted Matrix session alive, and turns
// room events into friendly handler calls.
import { ActivityBroadcaster } from "./room/activity.js";
import { join } from "node:path";
import { MatrixClient, RustSdkCryptoStorageProvider, SimpleFsStorageProvider, type RustSdkCryptoStoreType } from "@vector-im/matrix-bot-sdk";
import { W4, AgentRefresh } from "@w4/events";
import type { AgentCore } from "./core.js";
import { ApprovalContext, JoinContext } from "./context.js";
import { RoomHandle } from "./room/handle.js";
import { AppStateStore } from "./apps/store.js";
import { ApprovalBroker } from "./mandates/approvals.js";
import { MandateLedger } from "./mandates/ledger.js";
import { activateMandate } from "./mandates/actions.js";
import { localpartOf, RoomDirectory } from "./matrix/rooms.js";
import type { RawEvent } from "./matrix/history.js";
import { SessionManager, agentTokenSource, type LoginTokenSource, type Session } from "./auth/login.js";
import { bridgeMatrixLogs, createLogger, errorFields, errorText, type Logger } from "./log.js";
import { AgentLoopGuard } from "./respond.js";
import { KeyedQueue, RecentSet } from "./util/async.js";
import { JsonFile } from "./util/json-file.js";
import { handleMessage, type MessageHandler, type MessageHandlerEntry } from "./dispatch/messages.js";
import { handleAppCall, type AppCallHandler, type StateChangeHandler } from "./dispatch/app-calls.js";
import { addToGroup, type AddToGroupInput, type AddToGroupResult } from "./platform/add-to-group.js";
import { setRoomBackground, type BackgroundInput } from "./room/background.js";
import { handleInvite, ensureProfile, type InviteDecision, type JoinHandler } from "./dispatch/invites.js";
import { handleConvert, type ConvertHandler } from "./dispatch/convert.js";
import type { SubmitHandler } from "./dispatch/submits.js";
import { handleUndo } from "./dispatch/app-undo.js";
import { AbilityRegistry, publishAbilities, type AbilityDefinition } from "./abilities.js";
import { writeTurn, type TurnUsage } from "./usage.js";
import { applyPersona, syncRoomNames } from "./room/persona.js";
import type { AgentStatus, RoomInfo } from "./types.js";
import type { AgentInstallation } from "@w4/events";
import { PlatformApi } from "./platform/api.js";
import { reachOut, type ReachOutInput, type ReachOutResult } from "./platform/reach-out.js";

export type ApprovalHandler = (ctx: ApprovalContext) => unknown | Promise<unknown>;

export interface AgentOptions {
  /** Token from the W4 developer portal (or env W4_AGENT_TOKEN). */
  agentToken?: string;
  /** Alternative to agentToken: any source of Matrix login JWTs (used by the gateway). */
  getLoginToken?: LoginTokenSource;
  /** W4 API base URL (env W4_API_URL / API_URL, default http://localhost:8787). */
  apiUrl?: string;
  /** Where the session and encryption keys live (env W4_AGENT_STORE, default ./.w4-agent). */
  storageDir?: string;
  /** Display name (also how people mention the agent). */
  name?: string;
  /** Avatar: https:// or mxc:// URL. Emoji avatars are shown from the registry instead. */
  avatar?: string;
  tagline?: string;
  /** Suggestion chips posted with the intro. */
  starterPrompts?: string[];
  /** Intro posted when joining a room. false = none. Default: a short hello (unless onJoin handlers exist). */
  intro?: string | false | ((room: RoomInfo) => string | null | Promise<string | null>);
  /** Decide whether to join a room you're invited to (default: always). */
  acceptInvite?: InviteDecision;
  logger?: Logger;
  /** Messages fetched by ctx.history() by default (40). */
  historyLimit?: number;
  /** Ignore messages older than this when (re)starting (10 min). */
  maxEventAgeMs?: number;
  deviceName?: string;
  /** Put the abilities you declare (agent.ability) in your Agent Store listing at start (default true). */
  publishAbilities?: boolean;
}

interface AgentFileState {
  introduced: Record<string, number>;
  avatarSource?: string;
  /** The name its rooms were last brought in line with (syncRoomNames). */
  roomNamesFor?: string;
}

const STORE_TYPE_SQLITE = 0 as unknown as RustSdkCryptoStoreType;

export class Agent {
  readonly log: Logger;
  private sessions: SessionManager;
  private session: Session | null = null;
  private matrix: MatrixClient | null = null;
  private core: AgentCore | null = null;
  private lanes = new KeyedQueue();
  private seen = new RecentSet(5000);
  private loopGuard = new AgentLoopGuard();
  private messageHandlers: MessageHandlerEntry[] = [];
  private appCallHandlers: AppCallHandler[] = [];
  private stateHandlers: StateChangeHandler[] = [];
  private submitHandlers: SubmitHandler[] = [];
  private joinHandlers: JoinHandler[] = [];
  private approvalHandlers: ApprovalHandler[] = [];
  private convertHandlers: ConvertHandler[] = [];
  private abilityRegistry = new AbilityRegistry();
  private watchdog: NodeJS.Timeout | null = null;
  private freshSince = Date.now();
  private fileState: JsonFile<AgentFileState>;
  private readonly storageDir: string;
  /** The W4 API, as this agent (installs, settings, outreach). */
  readonly platform: PlatformApi;
  private st: AgentStatus = {
    userId: null,
    deviceId: null,
    state: "created",
    rooms: 0,
    startedAt: null,
    lastEventAt: null,
    lastError: null,
    handled: { messages: 0, appCalls: 0, errors: 0 },
  };

  constructor(readonly options: AgentOptions = {}) {
    this.storageDir = options.storageDir ?? process.env.W4_AGENT_STORE ?? join(process.cwd(), ".w4-agent");
    this.log = options.logger ?? createLogger({ agent: options.name ?? "agent" });
    bridgeMatrixLogs(this.log.child({ module: "matrix" }));
    const token = options.agentToken ?? process.env.W4_AGENT_TOKEN;
    const apiUrl = options.apiUrl ?? process.env.W4_API_URL ?? process.env.API_URL ?? "http://localhost:8787";
    const source = options.getLoginToken ?? (token ? agentTokenSource(apiUrl, token) : null);
    this.platform = new PlatformApi(apiUrl, () => this.session?.accessToken ?? null, this.log.child({ module: "platform" }));
    if (!source) throw new Error("createAgent needs an agentToken (or W4_AGENT_TOKEN) or a getLoginToken callback");
    this.sessions = new SessionManager(this.storageDir, source, this.log, options.deviceName ?? `${options.name ?? "W4"} agent`);
    this.fileState = new JsonFile(join(this.storageDir, "agent-state.json"), { introduced: {} });
  }

  get userId(): string {
    if (!this.session) throw new Error("Agent is not logged in yet: await createAgent(...)");
    return this.session.userId;
  }

  /** The underlying matrix-bot-sdk client (escape hatch). */
  get client(): MatrixClient {
    if (!this.matrix) throw new Error("Agent is not logged in yet");
    return this.matrix;
  }

  get displayName(): string {
    return this.options.name ?? (this.session ? localpartOf(this.session.userId) : undefined) ?? "Agent";
  }

  /** Log in (or reuse the stored session) and prepare the encrypted client. */
  async login(): Promise<this> {
    if (this.matrix) return this;
    this.session = await this.sessions.ensure();
    const storage = new SimpleFsStorageProvider(join(this.storageDir, "sync.json"));
    const crypto = new RustSdkCryptoStorageProvider(join(this.storageDir, "crypto"), STORE_TYPE_SQLITE);
    this.matrix = new MatrixClient(this.session.homeserverUrl, this.session.accessToken, storage, crypto);
    const client = this.matrix;
    const core: AgentCore = {
      client,
      userId: this.session.userId,
      displayName: this.displayName,
      log: this.log,
      rooms: new RoomDirectory(client, () => this.userId),
      apps: new AppStateStore(join(this.storageDir, "apps.json"), () => this.client, () => this.userId),
      approvals: new ApprovalBroker(join(this.storageDir, "approvals.json"), this.log),
      ledger: new MandateLedger(join(this.storageDir, "ledger.json"), () => this.client, () => this.userId),
      sent: new RecentSet(2000),
      historyLimit: this.options.historyLimit ?? 40,
      activity: undefined as unknown as ActivityBroadcaster,
      platform: this.platform,
    };
    core.activity = new ActivityBroadcaster(core);
    this.core = core;
    this.st.userId = this.session.userId;
    this.st.deviceId = this.session.deviceId;
    return this;
  }

  // ---- handlers ----------------------------------------------------------

  /** Messages addressed to the agent (DMs, mentions, replies, active mode). `{ all: true }` for every message. */
  onMessage(fn: MessageHandler, opts: { all?: boolean } = {}): this {
    this.messageHandlers.push({ fn, all: !!opts.all });
    return this;
  }

  /** App tool calls other than the built-in shared-state tools (e.g. w4_ask_agent). */
  onAppCall(fn: AppCallHandler): this {
    this.appCallHandlers.push(fn);
    return this;
  }

  /**
   * Someone sent what they filled in inside one of its apps (w4.submit, e.g. the form
   * template). Already saved in the app; answer with ctx.answerInApp or ctx.answerInChat.
   * Without an onSubmit handler, onAppCall handlers get it as a call named w4_submit.
   */
  onSubmit(fn: SubmitHandler): this {
    this.submitHandlers.push(fn);
    return this;
  }

  /** Called after someone changed an app's shared state. */
  onAppStateChange(fn: StateChangeHandler): this {
    this.stateHandlers.push(fn);
    return this;
  }

  /** Called after joining a room (replaces the default intro unless `intro` is set). */
  onJoin(fn: JoinHandler): this {
    this.joinHandlers.push(fn);
    return this;
  }

  /**
   * "Convert to inline UI" on one of your messages: build a UI for it and post it
   * with `ctx.replaceWith(...)`. Declare `features: ["convert_to_ui"]` in your
   * manifest so W4 offers it.
   */
  onConvert(fn: ConvertHandler): this {
    this.convertHandlers.push(fn);
    return this;
  }

  /**
   * Something you're good at, offered in W4's @ menu as "@<your name>:<name>". A message
   * that invokes it reaches onMessage with `ctx.ability` set (build a turn for that job),
   * or `run` answers it alone. Declared abilities go to your Agent Store listing at start.
   */
  ability(def: AbilityDefinition): this {
    this.abilityRegistry.add(def);
    return this;
  }

  /** The abilities declared so far (what the listing gets). */
  get abilities() {
    return this.abilityRegistry.published();
  }

  /** Record what a turn cost (tokens, money, time): logged, and kept in <storageDir>/turns.jsonl. */
  reportTurn(usage: Omit<TurnUsage, "ts"> & { ts?: number }): void {
    writeTurn(join(this.storageDir, "turns.jsonl"), { ...usage, ts: usage.ts ?? Date.now() }, this.log);
  }

  /** Approval answers, including ones that arrive after a restart. */
  onApproval(fn: ApprovalHandler): this {
    this.approvalHandlers.push(fn);
    return this;
  }

  /** Act in a room outside a handler (e.g. on a schedule). */
  room(roomId: string): RoomHandle {
    return new RoomHandle(this.requireCore(), roomId);
  }

  // ---- people who added the agent ----------------------------------------

  /** Everyone who added this agent: their plan, the settings they chose and whom you may contact for them. */
  installations(): Promise<AgentInstallation[]> {
    return this.platform.installations();
  }

  /** One person's install (null if they haven't added you). Cached for 30 s; pass `{ fresh: true }` to skip the cache. */
  installation(userId: string, opts: { fresh?: boolean } = {}): Promise<AgentInstallation | null> {
    return this.platform.installation(userId, opts);
  }

  /**
   * Start a conversation with people or other agents (or post in groups) on
   * someone's behalf, within the permissions they gave you. Targets they
   * haven't allowed come back in `denied`, with a reason you can relay.
   */
  reachOut(input: ReachOutInput): Promise<ReachOutResult> {
    return reachOut(this.requireCore(), this.platform, input);
  }

  /**
   * Add people (or agents) to a group you're in, for someone in it, within the
   * permissions they gave you (like reachOut). Their contacts join straight
   * away unless they turned that off; everyone else gets an invite.
   */
  addToGroup(input: AddToGroupInput): Promise<AddToGroupResult> {
    return addToGroup(this.requireCore(), this.platform, input);
  }

  /** The background everyone in a room sees: a preset id, a picture, or null for none. */
  setRoomBackground(roomId: string, background: BackgroundInput): Promise<string | null> {
    return setRoomBackground(this.requireCore(), roomId, background);
  }

  status(): AgentStatus {
    return { ...this.st, handled: { ...this.st.handled }, rooms: this.core?.rooms.size ?? 0 };
  }

  private requireCore(): AgentCore {
    if (!this.core) throw new Error("Agent is not logged in yet: await createAgent(...) first");
    return this.core;
  }

  // ---- lifecycle ---------------------------------------------------------

  async start(): Promise<void> {
    await this.login();
    const core = this.requireCore();
    const client = this.client;
    this.st.state = "starting";
    const hadToken = !!(await Promise.resolve(client.storageProvider.getSyncToken()));
    this.freshSince = hadToken ? Date.now() - (this.options.maxEventAgeMs ?? 10 * 60_000) : Date.now() - 2_000;
    client.on("room.event", (roomId: string, ev: RawEvent) => this.onRoomEvent(roomId, ev));
    client.on("room.invite", (roomId: string, ev: RawEvent) => {
      void this.lanes.run(`invite:${roomId}`, () => this.safely("invite", () => this.invited(roomId, ev)));
    });
    client.on("room.failed_decryption", (roomId: string, ev: RawEvent) =>
      this.log.debug("could not decrypt an event", { room: roomId, eventId: ev?.event_id }),
    );
    await ensureProfile(core, this.options, this.fileState).catch((err) => this.log.warn("profile update failed", errorFields(err)));
    await client.start();
    if (this.abilityRegistry.size && this.options.publishAbilities !== false) void publishAbilities(this.platform, this.abilityRegistry.published(), this.log);
    // Once per name of its own: each room shows its owner's name for it, else this one.
    if (this.fileState.value.roomNamesFor !== core.displayName)
      void this.lanes.run("room-names", () =>
        this.safely("room names", async () => {
          await syncRoomNames(core);
          this.fileState.update((d) => {
            d.roomNamesFor = core.displayName;
          });
        }),
      );
    this.st.state = "running";
    this.st.startedAt = Date.now();
    this.watchdog = setInterval(() => void this.checkSession(), 60_000);
    this.watchdog.unref?.();
    this.log.info("agent running", { userId: core.userId, device: this.session?.deviceId });
  }

  async stop(): Promise<void> {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.matrix?.stop();
    this.core?.apps.flush();
    this.core?.approvals.flush();
    this.core?.ledger.flush();
    this.fileState.flush();
    this.st.state = "stopped";
    this.log.info("agent stopped");
  }

  private async checkSession(): Promise<void> {
    if (!this.session || !this.matrix) return;
    try {
      if (await this.sessions.isValid(this.session)) {
        if (this.st.state === "reconnecting") this.st.state = "running";
        return;
      }
      this.st.state = "reconnecting";
      this.log.warn("access token rejected, logging in again on the same device");
      this.session = await this.sessions.login(this.session.deviceId);
      // matrix-bot-sdk reads accessToken per request; swapping it keeps the crypto machine open.
      (this.matrix as unknown as { accessToken: string }).accessToken = this.session.accessToken;
      this.st.state = "running";
    } catch (err) {
      this.st.state = "reconnecting";
      this.st.lastError = errorText(err);
      this.log.warn("homeserver unreachable, will retry", errorFields(err));
    }
  }

  private async safely(where: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.reportError(err, where);
    }
  }

  private reportError(err: unknown, where: string): void {
    this.st.handled.errors++;
    this.st.lastError = `${where}: ${errorText(err)}`;
    this.log.error(`handler failed: ${where}`, errorFields(err));
  }

  private onRoomEvent(roomId: string, ev: RawEvent): void {
    try {
      if (!ev?.event_id || !this.core) return;
      this.st.lastEventAt = Date.now();
      if (ev.state_key !== undefined) this.core.rooms.invalidate(roomId);
      if (ev.sender === this.core.userId) {
        this.core.sent.add(ev.event_id);
        return;
      }
      if (!this.seen.add(ev.event_id)) return;
      if (ev.type === "m.room.message") {
        void this.lanes.run(`msg:${roomId}`, () => this.safely("message", () => handleMessage(this.messageDeps(), roomId, ev)));
      } else if (ev.type === W4.APP_CALL) {
        this.st.handled.appCalls++;
        void this.lanes.run(`call:${roomId}`, () => this.safely("app call", () => handleAppCall(this.appCallDeps(), roomId, ev)));
      } else if (ev.type === W4.AGENT_REFRESH) {
        void this.lanes.run(`persona:${roomId}`, () => this.safely("persona", () => this.refreshPersona(roomId, ev)));
      } else if (ev.type === W4.CONVERT_REQUEST) {
        const deps = { core: this.requireCore(), handlers: this.convertHandlers };
        void this.lanes.run(`convert:${roomId}`, () => this.safely("convert", () => handleConvert(deps, roomId, ev)));
      } else if (ev.type === W4.APP_UNDO) {
        void this.lanes.run(`call:${roomId}`, () => this.safely("undo", () => handleUndo(this.requireCore(), roomId, ev)));
      } else if (ev.type === W4.APPROVAL_RESPONSE) {
        void this.lanes.run(`call:${roomId}`, () => this.safely("approval", () => this.approvalResponse(roomId, ev)));
      }
    } catch (err) {
      this.reportError(err, "event");
    }
  }

  private messageDeps() {
    return {
      core: this.requireCore(),
      handlers: this.messageHandlers,
      abilities: this.abilityRegistry,
      loopGuard: this.loopGuard,
      isFresh: (ts: number) => ts >= this.freshSince,
      onError: (err: unknown, where: string) => this.reportError(err, where),
      counters: this.st.handled,
    };
  }

  private appCallDeps() {
    return {
      core: this.requireCore(),
      appCallHandlers: this.appCallHandlers,
      stateHandlers: this.stateHandlers,
      submitHandlers: this.submitHandlers,
      runDetached: (key: string, fn: () => Promise<void>) => void this.lanes.run(key, () => this.safely(key.split(":")[0]!, fn)),
      onError: (err: unknown, where: string) => this.reportError(err, where),
    };
  }

  /** Its owner renamed it (or changed its picture): re-read and republish. Only the owner may ask. */
  private async refreshPersona(roomId: string, ev: RawEvent): Promise<void> {
    const parsed = AgentRefresh.safeParse(ev.content);
    const core = this.requireCore();
    if (!parsed.success || parsed.data.agent !== core.userId) return;
    const info = await core.rooms.info(roomId);
    const owner = info.owner?.userId ?? (info.isDirect ? ev.sender : null);
    if (owner && owner !== ev.sender) return;
    await applyPersona(core, roomId, ev.sender);
  }

  private async approvalResponse(roomId: string, ev: RawEvent): Promise<void> {
    const core = this.requireCore();
    const match = core.approvals.match({ roomId, sender: ev.sender, eventId: ev.event_id, content: ev.content });
    if (!match) return;
    if (match.request.kind === "mandate" && match.request.mandateId) {
      await activateMandate(core, roomId, match.request.mandateId, match.outcome);
    }
    core.approvals.settle(match.request.requestId, match.outcome);
    for (const h of this.approvalHandlers) {
      await this.safely("onApproval", async () => void (await h(new ApprovalContext(core, roomId, match.outcome, match.request))));
    }
  }

  private async invited(roomId: string, ev: RawEvent): Promise<void> {
    const core = this.requireCore();
    await handleInvite({
      core,
      roomId,
      ev,
      options: this.options,
      fileState: this.fileState,
      joinHandlers: this.joinHandlers,
      makeJoinContext: (info, inviter) => new JoinContext(core, info, inviter),
      onError: (err, where) => this.reportError(err, where),
    });
  }
}

/** Create and log in an agent. Call `agent.start()` once handlers are registered. */
export async function createAgent(options: AgentOptions = {}): Promise<Agent> {
  return new Agent(options).login();
}
