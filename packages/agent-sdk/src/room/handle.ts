// Everything an agent can do in one room. Contexts (message, app call,
// join, approval) extend this, so `ctx.reply(...)`, `ctx.sendApp(...)` etc.
// always target the right room.
import type { AppParticipant } from "@w4/app-kit";
import { conversationLink, W4, type LayoutArea, type Mandate, type RoomLayout, type Spend } from "@w4/events";
import type { AgentCore } from "../core.js";
import type {
  AppInput,
  AppStateSnapshot,
  ApprovalInput,
  ApprovalOutcome,
  HistoryEntry,
  MandateInput,
  MandateView,
  ReplyOptions,
  RoomInfo,
  SentApp,
  SpendInput,
  UpdateAppOptions,
} from "../types.js";
import { appMessageContent, initialResult, prepareApp } from "../apps/cards.js";
import { deliverableCard } from "../apps/deliver.js";
import { nextSnapshot } from "../apps/store.js";
import { fetchHistory } from "../matrix/history.js";
import { isTransientError, sleep, withRetry } from "../util/async.js";
import { editContent, relatesTo, textContent, type Relation } from "./content.js";
import { StreamingReply, type StreamingOptions } from "./streaming.js";
import { listMandates, proposeMandate, recordSpend, requestApproval } from "../mandates/actions.js";
import {
  addToRoomLayout,
  addTopic,
  addWebsite,
  clearRoomLayout,
  navigateWebsite,
  placeArea,
  removeFromRoomLayout,
  setAreaHeaderIn,
  setRoomLayout,
  showInArea,
  type PlaceOptions,
} from "./layout.js";
import { describeLayout, type DescribedLayout } from "./layout-describe.js";
import { reviseApp, undoApp, viewApp, type AppChanged, type AppView } from "./app-changes.js";
import type { AppChange } from "../apps/revise.js";
import { loadAppVersions, type AppVersions } from "../apps/versions.js";
import { errorText } from "../log.js";
import { setRoomBackground, type BackgroundInput } from "./background.js";

export class RoomHandle {
  constructor(
    protected readonly core: AgentCore,
    readonly roomId: string,
    protected readonly relation?: Relation,
  ) {}

  /** The agent's own Matrix user id. */
  get me(): string {
    return this.core.userId;
  }

  /** The thread this handle answers in (its root event id), if it's in one. */
  get threadRoot(): string | undefined {
    return this.relation?.threadRoot;
  }

  info(): Promise<RoomInfo> {
    return this.core.rooms.info(this.roomId);
  }

  /** Last `n` messages (decrypted, oldest first, edits applied). */
  async history(n = this.core.historyLimit): Promise<HistoryEntry[]> {
    const info = await this.info();
    return fetchHistory(this.core.client, this.roomId, this.core.userId, info.members, n);
  }

  async participants(): Promise<AppParticipant[]> {
    const info = await this.info();
    return info.members.map((m) => ({ userId: m.userId, displayName: m.displayName, isAgent: m.isAgent }));
  }

  /** Send any event (encrypted automatically in encrypted rooms), with retries. */
  async sendEvent(type: string, content: Record<string, unknown>): Promise<string> {
    const id = await withRetry(() => this.core.client.sendEvent(this.roomId, type, content), {
      retryable: isTransientError,
      attempts: 4,
      onRetry: (err, attempt) => this.core.log.warn("send failed, retrying", { room: this.roomId, type, attempt, error: errorText(err) }),
    });
    this.core.sent.add(id);
    return id;
  }

  /** React to a message with an emoji (an m.reaction annotation, like a person tapping one). */
  async react(eventId: string, key: string): Promise<string> {
    const emoji = key.trim();
    if (!emoji || emoji.length > 16) throw new Error("react needs one emoji");
    return this.sendEvent("m.reaction", { "m.relates_to": { rel_type: "m.annotation", event_id: eventId, key: emoji } });
  }

  /** Post a message (markdown ok). Returns the event id. */
  reply(text: string, opts: ReplyOptions = {}): Promise<string> {
    const rel: Relation | undefined = this.relation
      ? { threadRoot: this.relation.threadRoot, inReplyTo: opts.quote ? this.relation.inReplyTo : undefined }
      : undefined;
    return this.sendEvent("m.room.message", textContent(text, opts, rel));
  }

  /** Replace the text of a message this agent sent (used for streaming). */
  edit(eventId: string, text: string, opts: ReplyOptions = {}): Promise<string> {
    return this.sendEvent("m.room.message", editContent(eventId, text, opts));
  }

  async typing(on = true, timeoutMs = 25_000): Promise<void> {
    try {
      await this.core.client.setTyping(this.roomId, on, timeoutMs);
    } catch (err) {
      this.core.log.debug("typing notification failed", { room: this.roomId, error: String(err) });
    }
  }

  /** Show "typing…" while `fn` runs (refreshed every 15s). `fn` doesn't wait for it to be shown. */
  async withTyping<T>(fn: () => Promise<T>): Promise<T> {
    const shown = this.typing(true); // never rejects
    const timer = setInterval(() => void this.typing(true), 15_000);
    try {
      return await fn();
    } finally {
      clearInterval(timer);
      this.activity("");
      await shown; // "typing" lands before "stopped typing"
      await this.typing(false);
    }
  }

  /**
   * Tell the people here what you're doing right now — "Searching the web",
   * "Comparing prices" — shown live in the conversation while you work. End-to-end
   * encrypted and not stored in the room. Pass "" when done (typing ending clears it too).
   */
  activity(label: string, opts: { detail?: string; tool?: string } = {}): void {
    this.core.activity.set(this.roomId, {
      label: label.slice(0, 80),
      ...(opts.detail ? { detail: opts.detail.slice(0, 200) } : {}),
      ...(opts.tool ? { tool: opts.tool.slice(0, 64) } : {}),
      ts: Date.now(),
    });
  }

  /** Post a message that grows as text arrives (first send, then edits). */
  streamReply(opts?: StreamingOptions): StreamingReply {
    return new StreamingReply(this, opts);
  }

  /**
   * Post an interactive app: a template with data, generated HTML, or a full card.
   * `replaces`: one of your own messages this app takes the place of (W4 shows the app there instead of the text).
   * `inLayout`: if the room has a layout and you may change it, the app gets an area there too (`placed`).
   */
  async sendApp(input: AppInput, opts: { replaces?: string; inLayout?: boolean } = {}): Promise<SentApp> {
    const participants = await this.participants();
    const prepared = prepareApp(input, this.core.userId, participants);
    const card = await deliverableCard(this.core, this.roomId, prepared.card);
    // In a thread, the app goes in the thread too.
    const thread = this.relation?.threadRoot ? relatesTo({ threadRoot: this.relation.threadRoot }) : undefined;
    const replaces = opts.replaces ? { [W4.REPLACES_KEY]: opts.replaces } : {};
    const eventId = await this.sendEvent("m.room.message", { ...appMessageContent(card, prepared.capabilityId), ...replaces, ...(thread ? { "m.relates_to": thread } : {}) });
    const sc = card.initialResult?.structuredContent;
    const state = (sc?.state as Record<string, unknown> | undefined) ?? {};
    this.core.apps.save({
      appEventId: eventId,
      roomId: this.roomId,
      instanceId: card.instanceId,
      title: card.title,
      version: typeof sc?.version === "number" ? sc.version : 0,
      state,
      updatedAt: Date.now(),
      capabilityId: prepared.capabilityId,
    });
    this.core.log.info("app posted", { room: this.roomId, app: card.title, eventId });
    let placed = false;
    if (opts.inLayout) {
      placed = await this.addToLayout({ kind: "app", ref: eventId }).catch((err: unknown) => {
        this.core.log.debug("app not placed in the layout", { room: this.roomId, error: errorText(err) });
        return false;
      });
    }
    return { eventId, instanceId: card.instanceId, title: card.title, ...(opts.inLayout ? { placed } : {}) };
  }

  /** The room's layout (null: just the conversation) and whether you may change it. */
  async layout(): Promise<{ layout: RoomLayout | null; canEdit: boolean }> {
    const info = await this.info();
    return { layout: info.layout, canEdit: info.canEditLayout };
  }

  /** An area for a chat, an app or a website page, beside the others (rooms with a layout only). */
  addToLayout(area: Pick<LayoutArea, "kind" | "ref">): Promise<boolean> {
    return addToRoomLayout(this.core, this.roomId, area);
  }

  setLayout(layout: RoomLayout): Promise<void> {
    return setRoomLayout(this.core, this.roomId, layout);
  }

  removeFromLayout(areaId: string): Promise<void> {
    return removeFromRoomLayout(this.core, this.roomId, areaId);
  }

  /** The layout in words and as data: each area's id and what it shows (what the calls below take). */
  describeLayout(): Promise<DescribedLayout> {
    return describeLayout(this.core, this.roomId);
  }

  /** Like addToLayout, but where you say (`beside` an area, `dir`), with or without a header, starting a layout if asked (`create`). The new area's id, or null if it's already there. */
  placeInLayout(area: Pick<LayoutArea, "kind" | "ref">, opts?: PlaceOptions): Promise<string | null> {
    return placeArea(this.core, this.roomId, area, opts);
  }

  /** A website everyone here follows: you (and others who may edit the layout) move it. The area's id. */
  addWebsite(url: string, opts?: PlaceOptions & { title?: string }): Promise<string> {
    return addWebsite(this.core, this.roomId, url, opts);
  }

  /** Takes a website area to another page; everyone's view follows. */
  navigateWebsite(areaId: string, url: string, title?: string): Promise<void> {
    return navigateWebsite(this.core, this.roomId, areaId, url, title);
  }

  /** Starts a topic (a named thread of this room) in an area of its own. */
  addTopic(title: string, opts?: PlaceOptions): Promise<{ areaId: string; topicEventId: string }> {
    return addTopic(this.core, this.roomId, title, opts);
  }

  /** What an area shows instead (the conversation, a topic, an app, a page event); it stays where it is. */
  showInArea(areaId: string, what: Pick<LayoutArea, "kind" | "ref">): Promise<void> {
    return showInArea(this.core, this.roomId, areaId, what);
  }

  /** Shows or hides an area's header (its name; a website's address bar), for everyone. */
  setAreaHeader(areaId: string, on: boolean): Promise<void> {
    return setAreaHeaderIn(this.core, this.roomId, areaId, on);
  }

  /** Back to just the conversation, for everyone. */
  clearLayout(): Promise<void> {
    return clearRoomLayout(this.core, this.roomId);
  }

  /** Current shared state of an app this agent owns (cache, else replayed from the room). */
  getAppState(appEventId: string): Promise<AppStateSnapshot | null> {
    return this.core.apps.get(this.roomId, appEventId);
  }

  /** Apps this agent posted in this room, most recently updated first. */
  openApps(): AppStateSnapshot[] {
    return this.core.apps.forRoom(this.roomId);
  }

  /** Merge a patch into an app's shared state and broadcast it (w4.app.update). */
  async updateApp(appEventId: string, patch: Record<string, unknown>, opts: UpdateAppOptions = {}): Promise<AppStateSnapshot> {
    return this.core.apps.withLock(appEventId, async () => {
      const current = await this.getAppState(appEventId);
      if (!current) throw new Error(`Unknown app ${appEventId} (not posted by this agent in this room)`);
      const next = nextSnapshot(current, patch, opts);
      await this.broadcast(next, opts.description);
      return next;
    });
  }

  /**
   * Change one of your apps in place (an edit of its card): new template data or HTML,
   * a new title, summary or icon. It stays where people put it, with their state.
   */
  reviseApp(appEventId: string, change: AppChange): Promise<AppChanged> {
    return reviseApp(this, this.core, appEventId, change);
  }

  /** Put back the version the app's latest one came from. Null: nothing to undo (or it changed again since `revision`). */
  undoApp(appEventId: string, opts: { revision?: number; by?: string } = {}): Promise<AppChanged | null> {
    return undoApp(this, this.core, appEventId, opts);
  }

  /** An app here as a model reads it: your own with its template data or HTML; anyone's state. */
  viewApp(appEventId: string): Promise<AppView | null> {
    return viewApp(this.core, this.roomId, appEventId);
  }

  /** An app's versions: the card as posted and each change its agent made. */
  appVersions(appEventId: string): Promise<AppVersions | null> {
    return loadAppVersions(this.core.client, this.roomId, appEventId);
  }

  /** Send w4.app.update for a snapshot and remember it. */
  async broadcast(snapshot: AppStateSnapshot, description?: string): Promise<void> {
    const participants = await this.participants();
    const result = initialResult(description ?? "Updated", snapshot.state, participants);
    result.structuredContent = { ...result.structuredContent, version: snapshot.version };
    await this.sendEvent(W4.APP_UPDATE, { appEventId: snapshot.appEventId, version: snapshot.version, result });
    this.core.apps.save(snapshot);
  }

  /** Ask a person to approve something. Resolves when they answer (or it expires). */
  requestApproval(input: ApprovalInput): Promise<ApprovalOutcome> {
    return requestApproval(this, this.core, input);
  }

  /** Propose a spending mandate and ask its owner to approve it. */
  proposeMandate(input: MandateInput): Promise<{ mandate: Mandate; approval: Promise<ApprovalOutcome> }> {
    return proposeMandate(this, this.core, input);
  }

  /** Mandates for this agent in this room, with remaining budget. */
  mandates(): Promise<MandateView[]> {
    return listMandates(this.core, this.roomId);
  }

  /** Record a (v1: simulated) spend. Throws SpendRejectedError if the mandate doesn't allow it. */
  recordSpend(input: SpendInput): Promise<Spend> {
    return recordSpend(this, this.core, input);
  }

  /** The background everyone here sees: a preset id ("dawn"), a picture, or null for none. */
  setBackground(background: BackgroundInput): Promise<string | null> {
    return setRoomBackground(this.core, this.roomId, background);
  }

  /** A link that opens this conversation (or one of its messages) in W4, for messages and apps. */
  link(eventId?: string): string {
    return conversationLink(this.roomId, eventId);
  }

  /** Small pause helper for pacing multi-message replies. */
  pause(ms: number): Promise<void> {
    return sleep(ms);
  }
}
