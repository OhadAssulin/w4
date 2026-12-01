import { describe, expect, it } from "vitest";
import { MAX_STATE_BYTES, StateTooLargeError, nextSnapshot, snapshotFromEvents } from "../src/apps/store.js";
import type { AppStateSnapshot } from "../src/types.js";
import type { RawEvent } from "../src/matrix/history.js";

const snap = (state: Record<string, unknown>, version = 0): AppStateSnapshot => ({ appEventId: "$app", roomId: "!r", version, state, updatedAt: 0 });

describe("nextSnapshot", () => {
  it("merges patches and bumps the version", () => {
    const next = nextSnapshot(snap({ budget: 1200, filters: { blues: true } }), { budget: 1000, filters: { rock: true } });
    expect(next.version).toBe(1);
    expect(next.state).toEqual({ budget: 1000, filters: { blues: true, rock: true } });
  });
  it("deletes keys with null and replaces arrays", () => {
    const next = nextSnapshot(snap({ a: 1, list: [1, 2, 3] }), { a: null, list: [4] });
    expect(next.state).toEqual({ list: [4] });
  });
  it("substitutes $me with the caller so concurrent votes don't collide", () => {
    let s = nextSnapshot(snap({ votes: {} }), { votes: { $me: "oak" } }, { me: "@maya:w4.local" });
    s = nextSnapshot(s, { votes: { $me: "bird" } }, { me: "@noa:w4.local" });
    expect(s.state.votes).toEqual({ "@maya:w4.local": "oak", "@noa:w4.local": "bird" });
    expect(s.version).toBe(2);
  });
  it("can replace the whole state", () => {
    expect(nextSnapshot(snap({ a: 1 }), { b: 2 }, { replace: true }).state).toEqual({ b: 2 });
  });
  it("ignores prototype-polluting keys", () => {
    const next = nextSnapshot(snap({}), JSON.parse('{"__proto__": {"polluted": true}, "ok": 1}'));
    expect(next.state).toEqual({ ok: 1 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("rejects states over the size limit", () => {
    expect(() => nextSnapshot(snap({}), { blob: "x".repeat(MAX_STATE_BYTES) })).toThrow(StateTooLargeError);
  });
  it("does not mutate the previous snapshot", () => {
    const prev = snap({ filters: { a: true } });
    nextSnapshot(prev, { filters: { b: true } });
    expect(prev.state).toEqual({ filters: { a: true } });
  });
});

const update = (version: number, state: Record<string, unknown>, sender = "@agent-scout:w4.local", appEventId = "$app"): RawEvent => ({
  event_id: `$u${version}`,
  type: "w4.app.update",
  sender,
  origin_server_ts: version,
  content: { appEventId, version, result: { content: [], structuredContent: { state, version } } },
});

describe("snapshotFromEvents", () => {
  it("picks the highest version from the owning agent", () => {
    const s = snapshotFromEvents("$app", "!r", "@agent-scout:w4.local", [update(2, { v: 2 }), update(5, { v: 5 }), update(3, { v: 3 })]);
    expect(s).toMatchObject({ version: 5, state: { v: 5 } });
  });
  it("ignores forged updates from other senders and other apps", () => {
    const s = snapshotFromEvents("$app", "!r", "@agent-scout:w4.local", [update(1, { v: 1 }), update(9, { evil: true }, "@mallory:w4.local"), update(7, { other: true }, undefined, "$other")]);
    expect(s).toMatchObject({ version: 1, state: { v: 1 } });
  });
  it("returns null when there are no updates", () => {
    expect(snapshotFromEvents("$app", "!r", "@agent-scout:w4.local", [])).toBeNull();
  });
});
