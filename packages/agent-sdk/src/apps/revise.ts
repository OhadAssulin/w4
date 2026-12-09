// Changing an app in place (pure): the new card from the current one and what
// the agent asked to change. Template apps re-render from new data and keep what
// people did (likes, votes, their toggles); HTML apps keep their state. The card
// keeps its instance id, resource URI and display mode, so it stays where people put it.
import {
  authorHtml,
  buildAppDocument,
  imagesOfDocument,
  isTemplateName,
  keepPeoplesState,
  mergeState,
  renderTemplate,
  restoreImages,
  templateDataFromState,
  type AppParticipant,
  type TemplateName,
} from "@w4/app-kit";
import { APP_MIME, AppCard, W4, type AppRevision } from "@w4/events";
import { initialResult } from "./cards.js";
import { MAX_STATE_BYTES, StateTooLargeError } from "./store.js";
import type { AppVersion } from "./versions.js";

type State = Record<string, unknown>;

/** What an agent changes about one of its apps. Leave out what stays. */
export interface AppChange {
  /** One line on what changed, shown to everyone ("Added a price filter"). */
  note: string;
  /** Who asked (a person or agent in the room). */
  by?: string;
  title?: string;
  summary?: string;
  icon?: string;
  /** Template apps: the template's new data (or another template, with its data). */
  template?: TemplateName;
  data?: unknown;
  /** HTML apps: the new HTML (a fragment or a whole document), replacing the old. */
  html?: string;
  csp?: { connectDomains?: string[]; resourceDomains?: string[] };
  /** The shared state: merged (patch) or replaced. By default it stays. */
  state?: { patch?: State; replace?: State };
}

export interface RevisedCard {
  card: AppCard;
  state: State;
  stateChanged: boolean;
}

/** The template an app was made from, if any. */
export function templateOf(card: AppCard): TemplateName | null {
  const t = card.toolInput.template;
  return typeof t === "string" && isTemplateName(t) ? t : null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function checkSize(state: State): State {
  const bytes = Buffer.byteLength(JSON.stringify(state));
  if (bytes > MAX_STATE_BYTES) throw new StateTooLargeError(bytes);
  return state;
}

/** Pure: the changed card and state. `doc` is the current document (inline or downloaded). */
export function reviseCard(input: { card: AppCard; doc: string; state: State; participants: AppParticipant[] }, change: AppChange): RevisedCard {
  const { card, doc, state, participants } = input;
  const current = templateOf(card);
  const template = change.html !== undefined ? null : (change.template ?? current);
  if (change.template && change.html !== undefined) throw new Error("Give either a template with its data or html, not both.");
  if (change.template && change.template !== current && change.data === undefined) throw new Error(`Give the data for the ${change.template} template.`);
  let fragment: string;
  let nextState = state;
  let title = change.title ?? card.title;
  let summary = change.summary ?? card.summary;
  let toolInput: State = card.toolInput;
  if (template && (change.data !== undefined || change.template)) {
    const images = imagesOfDocument(doc);
    const rendered = renderTemplate(template, restoreImages(change.data ?? templateDataFromState(template, state), images));
    if (template === current) {
      const before = renderTemplate(template, restoreImages(templateDataFromState(template, state), images)).state;
      nextState = keepPeoplesState(template, rendered.state, before, state);
    } else nextState = rendered.state;
    fragment = rendered.html;
    title = change.title ?? rendered.title;
    summary = change.summary ?? rendered.summary;
    toolInput = { template };
  } else if (change.html !== undefined) {
    fragment = change.html;
    toolInput = {};
  } else {
    fragment = authorHtml(doc);
  }
  if (change.state?.replace) nextState = { ...change.state.replace };
  else if (change.state?.patch) nextState = mergeState(nextState, change.state.patch);
  checkSize(nextState);
  const csp = change.csp ? { connectDomains: change.csp.connectDomains ?? [], resourceDomains: change.csp.resourceDomains ?? [] } : card.csp;
  const html = buildAppDocument({ title, html: fragment, state: nextState, participants, csp });
  const next = AppCard.parse({
    ...card,
    title,
    summary,
    icon: change.icon ?? card.icon,
    resource: { uri: card.resource.uri, mimeType: APP_MIME, html },
    toolInput,
    initialResult: initialResult(summary, nextState, participants),
    csp,
  });
  return { card: next, state: nextState, stateChanged: !same(nextState, state) };
}

/** What Undo puts back on screen, and the revision it's sent as. Null: nothing to undo. */
export interface UndoPlan {
  target: AppVersion;
  state: State;
  stateChanged: boolean;
  revision: AppRevision;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Pure: Undo of the latest version: the version it came from, with people's state kept. */
export function planUndo(versions: AppVersion[], state: State, by?: string): UndoPlan | null {
  const latest = versions[versions.length - 1];
  const from = latest?.revision?.from;
  if (!latest || from === undefined) return null;
  const target = versions.find((v) => v.n === from);
  if (!target) return null;
  const template = templateOf(target.card);
  const targetState = (target.card.initialResult?.structuredContent?.state ?? {}) as State;
  const latestState = (latest.card.initialResult?.structuredContent?.state ?? {}) as State;
  let next = state;
  if (template && template === templateOf(latest.card)) next = keepPeoplesState(template, targetState, latestState, state);
  else if (template) next = targetState;
  return {
    target,
    state: next,
    stateChanged: !same(next, state),
    revision: {
      n: latest.n + 1,
      ...(target.revision?.from !== undefined ? { from: target.revision.from } : {}),
      restores: target.n,
      ...(by ? { by } : {}),
      note: clip(latest.revision?.note ? `Put back the version before "${latest.revision.note}"` : "Put back the previous version", 200),
    },
  };
}

/** Pure: the m.replace event that shows `card` in the app's place, as revision `revision`. */
export function appEditContent(appEventId: string, card: AppCard, revision: AppRevision, opts: { capabilityId?: string; replaces?: string } = {}): Record<string, unknown> {
  const fallback = card.summary ? `${card.title} — ${card.summary}` : card.title;
  return {
    msgtype: W4.APP_MSGTYPE,
    body: `* ${card.title} (changed)`,
    "m.new_content": {
      msgtype: W4.APP_MSGTYPE,
      body: `${fallback} (open in W4 to use this app)`,
      [W4.APP_MSGTYPE]: card,
      [W4.AGENT_KEY]: true,
      ...(opts.capabilityId ? { "w4.capability": opts.capabilityId } : {}),
      ...(opts.replaces ? { [W4.REPLACES_KEY]: opts.replaces } : {}),
      [W4.REVISION_KEY]: revision,
    },
    "m.relates_to": { rel_type: "m.replace", event_id: appEventId },
  };
}
