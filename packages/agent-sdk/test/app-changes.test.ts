import { describe, expect, it } from "vitest";
import { authorHtml, TEMPLATES } from "@w4/app-kit";
import { W4, type AppCard } from "@w4/events";
import { appEditContent, planUndo, reviseCard, templateOf } from "../src/apps/revise.js";
import { prepareApp } from "../src/apps/cards.js";
import { versionsFrom, type AppVersion } from "../src/apps/versions.js";
import { describeApp, describeRefApps } from "../src/tools/app-tools.js";
import { buildHistory, type RawEvent } from "../src/matrix/history.js";

const noa = "@agent-noa:w4.local";
const people = [{ userId: "@ben:w4.local", displayName: "Ben", isAgent: false }];
const stateOf = (card: AppCard) => card.initialResult!.structuredContent!.state as Record<string, unknown>;

const shortlist = prepareApp({ template: "shortlist", data: TEMPLATES.shortlist.example, displayMode: "inline" }, noa, people).card;
const htmlApp = prepareApp({ html: "<main>v1</main>", title: "Counter", state: { count: 2 } }, noa, people).card;

describe("reviseCard", () => {
  it("re-renders a template app from new data and keeps likes and its place", () => {
    const likes = { "@ben:w4.local": { x: true } };
    const state = { ...stateOf(shortlist), likes };
    const data = { ...(TEMPLATES.shortlist.example as Record<string, unknown>), title: "Hotels by the sea" };
    const r = reviseCard({ card: shortlist, doc: shortlist.resource.html!, state, participants: people }, { note: "Renamed", data });
    expect(r.card.title).toBe("Hotels by the sea");
    expect(r.card.instanceId).toBe(shortlist.instanceId);
    expect(r.card.resource.uri).toBe(shortlist.resource.uri);
    expect(r.card.displayMode).toBe("inline");
    expect(templateOf(r.card)).toBe("shortlist");
    expect(r.state.likes).toEqual(likes);
    expect(r.stateChanged).toBe(true);
  });

  it("replaces an HTML app's HTML and keeps its state", () => {
    const r = reviseCard({ card: htmlApp, doc: htmlApp.resource.html!, state: { count: 5 }, participants: people }, { note: "Bigger", html: "<main>v2</main>" });
    expect(authorHtml(r.card.resource.html!)).toBe("<main>v2</main>");
    expect(r.state).toEqual({ count: 5 });
    expect(r.stateChanged).toBe(false);
    expect(r.card.title).toBe("Counter");
  });

  it("changes only the title, keeping the document's content", () => {
    const r = reviseCard({ card: htmlApp, doc: htmlApp.resource.html!, state: { count: 2 }, participants: people }, { note: "Renamed", title: "Tally" });
    expect(r.card.title).toBe("Tally");
    expect(authorHtml(r.card.resource.html!)).toBe("<main>v1</main>");
  });

  it("patches or replaces state when asked, and refuses mixed or incomplete changes", () => {
    const base = { card: htmlApp, doc: htmlApp.resource.html!, state: { count: 2 }, participants: people };
    expect(reviseCard(base, { note: "x", state: { patch: { extra: 1 } } }).state).toEqual({ count: 2, extra: 1 });
    expect(reviseCard(base, { note: "x", state: { replace: { n: 1 } } }).state).toEqual({ n: 1 });
    expect(() => reviseCard(base, { note: "x", template: "poll", html: "<p></p>" })).toThrow();
    expect(() => reviseCard(base, { note: "x", template: "poll" })).toThrow(/data/);
  });
});

const ev = (id: string, ts: number, content: Record<string, unknown>, sender = noa): RawEvent => ({ event_id: id, type: "m.room.message", sender, origin_server_ts: ts, content });
const original = ev("$app", 1, { msgtype: W4.APP_MSGTYPE, body: "Counter", [W4.APP_MSGTYPE]: htmlApp, [W4.AGENT_KEY]: true });
const edit = (id: string, ts: number, card: AppCard, n: number, extra: Record<string, unknown> = {}, sender = noa) =>
  ev(id, ts, appEditContent("$app", card, { n, from: n - 1, note: `change ${n}`, ...extra }), sender);

describe("versionsFrom", () => {
  it("keeps the sender's revised edits in order, and nobody else's", () => {
    const v1 = { ...htmlApp, title: "One" };
    const v2 = { ...htmlApp, title: "Two" };
    const versions = versionsFrom("!r", original, [edit("$e2", 3, v2, 2), edit("$e1", 2, v1, 1), edit("$x", 4, { ...htmlApp, title: "Evil" }, 3, {}, "@mallory:w4.local")]);
    expect(versions?.versions.map((v) => v.card.title)).toEqual(["Counter", "One", "Two"]);
    expect(versions?.latest.n).toBe(2);
    expect(versions?.latest.eventId).toBe("$e2");
  });

  it("is null for something that isn't an app", () => {
    expect(versionsFrom("!r", ev("$t", 1, { msgtype: "m.text", body: "hi" }), [])).toBeNull();
  });
});

describe("planUndo", () => {
  const version = (n: number, title: string, from?: number, restores?: number): AppVersion => ({
    n,
    card: { ...htmlApp, title },
    revision: n ? { n, note: `note ${n}`, ...(from !== undefined ? { from } : {}), ...(restores !== undefined ? { restores } : {}) } : null,
    eventId: `$v${n}`,
    ts: n,
  });

  it("walks back one version each time, and stops at the original", () => {
    const v = [version(0, "A"), version(1, "B", 0), version(2, "C", 1)];
    const first = planUndo(v, { count: 1 }, "@ben:w4.local")!;
    expect(first.target.card.title).toBe("B");
    expect(first.revision).toEqual({ n: 3, from: 0, restores: 1, by: "@ben:w4.local", note: 'Put back the version before "note 2"' });
    const second = planUndo([...v, { ...first.target, n: 3, revision: first.revision }], { count: 1 })!;
    expect(second.target.card.title).toBe("A");
    expect(second.revision.from).toBeUndefined();
    expect(planUndo([...v, { ...second.target, n: 4, revision: second.revision }], {})).toBeNull();
    expect(planUndo([version(0, "A")], {})).toBeNull();
  });

  it("keeps an HTML app's state", () => {
    const plan = planUndo([version(0, "A"), version(1, "B", 0)], { count: 9 })!;
    expect(plan.state).toEqual({ count: 9 });
    expect(plan.stateChanged).toBe(false);
  });
});

describe("for models", () => {
  it("shows my app with its source, and another agent's without", () => {
    const mine = describeApp({ appEventId: "$a", title: "Counter", summary: "", agent: noa, mine: true, revision: 1, note: "Bigger", state: { count: 2 }, version: 3, source: { html: "<main/>" } });
    expect(mine).toContain("yours: change it with revise_app");
    expect(mine).toContain("<main/>");
    const theirs = describeRefApps([{ appEventId: "$b", title: "List", summary: "", agent: "@agent-yael:w4.local", mine: false, revision: 0, state: {}, version: 0 }], { "@agent-yael:w4.local": "Yael" });
    expect(theirs).toContain("made by Yael: only Yael can change it");
    expect(describeRefApps([])).toBe("");
  });

  it("history shows a changed app's new title", () => {
    const history = buildHistory([original, edit("$e1", 2, { ...htmlApp, title: "Tally" }, 1)], noa, []);
    expect(history).toHaveLength(1);
    expect(history[0]!.app?.title).toBe("Tally");
  });
});
