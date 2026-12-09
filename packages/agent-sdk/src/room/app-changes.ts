// Changing an app where it lives: an m.replace of the card by its own agent, so the
// app keeps its event id (and with it every place people put it, and its state).
// Also Undo, and reading an app the way a model needs it (its template data or HTML).
import { authorHtml, templateDataFromState } from "@w4/app-kit";
import type { AppRef, AppRevision } from "@w4/events";
import type { AgentCore } from "../core.js";
import { deliverableCard } from "../apps/deliver.js";
import { appEditContent, planUndo, reviseCard, templateOf, type AppChange } from "../apps/revise.js";
import { replayAppState } from "../apps/store.js";
import { loadAppVersions, loadDocument, type AppVersions } from "../apps/versions.js";
import type { AppStateSnapshot } from "../types.js";
import type { RoomHandle } from "./handle.js";

export interface AppChanged {
  /** The edit's event id. */
  eventId: string;
  revision: AppRevision;
  title: string;
  stateChanged: boolean;
}

/** How a model sees an app: what it is made of, its state, and whether it may change it. */
export interface AppView {
  appEventId: string;
  title: string;
  summary: string;
  /** The app's agent (the card's sender). */
  agent: string;
  /** This agent made it, so it can change it. */
  mine: boolean;
  /** 0: as posted. */
  revision: number;
  /** What the latest change was. */
  note?: string;
  state: Record<string, unknown>;
  version: number;
  /** Only for the agent's own apps: a template's data, or the HTML it wrote. */
  source?: { template: string; data: Record<string, unknown> } | { html: string };
}

export class AppChangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppChangeError";
  }
}

async function mine(core: AgentCore, roomId: string, appEventId: string): Promise<{ versions: AppVersions; snapshot: AppStateSnapshot }> {
  const versions = await loadAppVersions(core.client, roomId, appEventId);
  if (!versions) throw new AppChangeError(`There's no app ${appEventId} in this conversation (or it can't be read).`);
  if (versions.sender !== core.userId) throw new AppChangeError("Only the agent that made an app can change it.");
  const snapshot = await core.apps.get(roomId, appEventId);
  if (!snapshot) throw new AppChangeError(`The app ${appEventId}'s state can't be read.`);
  return { versions, snapshot };
}

async function sendVersion(h: RoomHandle, core: AgentCore, content: Record<string, unknown>, snapshot: AppStateSnapshot, state: Record<string, unknown>, stateChanged: boolean, note: string): Promise<string> {
  const eventId = await h.sendEvent("m.room.message", content);
  const title = ((content["m.new_content"] as Record<string, unknown>)["w4.app"] as { title: string }).title;
  if (stateChanged) await h.broadcast({ ...snapshot, title, state, version: snapshot.version + 1, updatedAt: Date.now() }, note);
  else core.apps.save({ ...snapshot, title });
  return eventId;
}

/** Change one of this agent's apps in place. Throws AppChangeError for an app it didn't make. */
export function reviseApp(h: RoomHandle, core: AgentCore, appEventId: string, change: AppChange): Promise<AppChanged> {
  return core.apps.withLock(appEventId, async () => {
    const { versions, snapshot } = await mine(core, h.roomId, appEventId);
    const latest = versions.latest;
    const doc = await loadDocument(core.client, latest.card);
    const revised = reviseCard({ card: latest.card, doc, state: snapshot.state, participants: await h.participants() }, change);
    const card = await deliverableCard(core, h.roomId, revised.card);
    const revision: AppRevision = { n: latest.n + 1, from: latest.n, ...(change.by ? { by: change.by } : {}), note: change.note.slice(0, 200) };
    const content = appEditContent(appEventId, card, revision, { capabilityId: versions.capabilityId, replaces: versions.replaces });
    const eventId = await sendVersion(h, core, content, snapshot, revised.state, revised.stateChanged, change.note);
    core.log.info("app changed", { room: h.roomId, app: card.title, appEventId, revision: revision.n });
    return { eventId, revision, title: card.title, stateChanged: revised.stateChanged };
  });
}

/**
 * Put back the version the app's latest one came from (Undo). `revision`: the
 * version the person saw; if the app changed again since, nothing happens (null).
 */
export function undoApp(h: RoomHandle, core: AgentCore, appEventId: string, opts: { revision?: number; by?: string } = {}): Promise<AppChanged | null> {
  return core.apps.withLock(appEventId, async () => {
    const { versions, snapshot } = await mine(core, h.roomId, appEventId);
    if (opts.revision !== undefined && versions.latest.n !== opts.revision) return null;
    const plan = planUndo(versions.versions, snapshot.state, opts.by);
    if (!plan) return null;
    const content = appEditContent(appEventId, plan.target.card, plan.revision, { capabilityId: versions.capabilityId, replaces: versions.replaces });
    const eventId = await sendVersion(h, core, content, snapshot, plan.state, plan.stateChanged, plan.revision.note);
    core.log.info("app change undone", { room: h.roomId, appEventId, revision: plan.revision.n, restores: plan.target.n });
    return { eventId, revision: plan.revision, title: plan.target.card.title, stateChanged: plan.stateChanged };
  });
}

/** One app as a model sees it (null: not an app here, or not readable). Its source only if it's this agent's. */
export async function viewApp(core: AgentCore, roomId: string, appEventId: string): Promise<AppView | null> {
  const versions = await loadAppVersions(core.client, roomId, appEventId);
  if (!versions) return null;
  const isMine = versions.sender === core.userId;
  const snapshot = isMine ? await core.apps.get(roomId, appEventId) : await replayAppState(core.client, roomId, appEventId);
  const card = versions.latest.card;
  const state = snapshot?.state ?? ((card.initialResult?.structuredContent?.state ?? {}) as Record<string, unknown>);
  const view: AppView = {
    appEventId,
    title: card.title,
    summary: card.summary,
    agent: versions.sender,
    mine: isMine,
    revision: versions.latest.n,
    ...(versions.latest.revision?.note ? { note: versions.latest.revision.note } : {}),
    state,
    version: snapshot?.version ?? 0,
  };
  if (!isMine) return view;
  const template = templateOf(card);
  if (template) return { ...view, source: { template, data: templateDataFromState(template, state) } };
  const doc = await loadDocument(core.client, card).catch(() => null);
  return doc ? { ...view, source: { html: authorHtml(doc) } } : view;
}

/** The apps a message refers to with @, as a model sees them (in the message's order). */
export async function viewRefApps(core: AgentCore, roomId: string, refs: AppRef[]): Promise<AppView[]> {
  const views = await Promise.all(refs.map((r) => viewApp(core, roomId, r.eventId).catch(() => null)));
  return views.filter((v): v is AppView => v !== null);
}
