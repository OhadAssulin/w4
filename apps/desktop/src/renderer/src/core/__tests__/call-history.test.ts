import { describe, expect, it } from "vitest";
import { callResults, formatCallDuration, type CallPresence } from "../call-history";

const ava = "@ava:w4";
const ben = "@ben:w4";
const join = (userId: string, ts: number): CallPresence => ({ userId, ts, joined: true });
const leave = (userId: string, ts: number): CallPresence => ({ userId, ts, joined: false });

describe("callResults", () => {
  it("measures an answered call from the answer to the last person leaving", () => {
    const r = callResults([{ id: "c1", senderId: ava, ts: 1000 }], [join(ava, 990), join(ben, 5000), leave(ava, 65000), leave(ben, 65500)], [], ben);
    expect(r.get("c1")).toEqual({ outcome: "answered", declinedBy: null, durationMs: 60500, latest: true });
  });

  it("has no duration while someone is still in the call", () => {
    const r = callResults([{ id: "c1", senderId: ava, ts: 1000 }], [join(ben, 2000), leave(ben, 3000), join(ben, 4000)], [], ben);
    expect(r.get("c1")?.durationMs).toBeNull();
  });

  it("is missed for the person called, and no answer for the caller", () => {
    const starts = [{ id: "c1", senderId: ava, ts: 1000 }];
    const presence = [join(ava, 990), leave(ava, 60000)];
    expect(callResults(starts, presence, [], ben).get("c1")?.outcome).toBe("missed");
    expect(callResults(starts, presence, [], ava).get("c1")?.outcome).toBe("no-answer");
  });

  it("records who declined", () => {
    const r = callResults([{ id: "c1", senderId: ava, ts: 1000 }], [join(ava, 990), leave(ava, 3000)], [{ callId: "c1", userId: ben }], ava);
    expect(r.get("c1")).toMatchObject({ outcome: "declined", declinedBy: ben });
  });

  it("keeps each call's joins to its own window and marks the newest", () => {
    const r = callResults(
      [
        { id: "c2", senderId: ben, ts: 10_000 },
        { id: "c1", senderId: ava, ts: 1000 },
      ],
      [join(ava, 990), leave(ava, 5000), join(ben, 9990), join(ava, 12_000)],
      [],
      ava,
    );
    expect(r.get("c1")).toMatchObject({ outcome: "no-answer", latest: false });
    expect(r.get("c2")).toMatchObject({ outcome: "answered", latest: true, durationMs: null });
  });

  it("ends a call when the last person leaves, even if the next call's caller joins right after", () => {
    // Real event order: the next caller's join lands just before their own call notification.
    const r = callResults(
      [
        { id: "c1", senderId: ben, ts: 6243 },
        { id: "c2", senderId: ava, ts: 13562 },
      ],
      [join(ben, 6196), join(ava, 6321), leave(ben, 11615), leave(ava, 11616), join(ava, 13514)],
      [],
      ben,
    );
    expect(r.get("c1")).toMatchObject({ outcome: "answered", durationMs: 5295 });
  });
});

describe("formatCallDuration", () => {
  it("reads naturally", () => {
    expect(formatCallDuration(45_000)).toBe("45 s");
    expect(formatCallDuration(180_000)).toBe("3 min");
    expect(formatCallDuration(65 * 60_000)).toBe("1 h 05 min");
  });
});
