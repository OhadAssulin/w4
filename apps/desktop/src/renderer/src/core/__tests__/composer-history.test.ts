import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { atHistoryEdge, forgetSent, HISTORY_MAX, newestRooms, rememberSent, sentIn, stepHistory, withSent } = await import("../composer-history");

const maya = { userId: "@maya:w4.local", name: "Maya", isAgent: false };

describe("composer history", () => {
  beforeEach(() => forgetSent());

  it("keeps the last 50 sent here, oldest first, with the same text once", () => {
    let list = withSent([], { text: "a" });
    list = withSent(list, { text: "b" });
    list = withSent(list, { text: "a" });
    expect(list.map((e) => e.text)).toEqual(["b", "a"]);
    for (let i = 0; i < 70; i++) list = withSent(list, { text: `m${i}` });
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list.at(-1)!.text).toBe("m69");
    expect(list[0]!.text).toBe("m20");
  });

  it("is one history per conversation, saved on the device with the mentions, and forgotten on sign-out", () => {
    rememberSent("!a", { text: " hi @Maya ", mentions: [maya] });
    rememberSent("!a", { text: "   " });
    rememberSent("!b", { text: "other room" });
    expect(sentIn("!a")).toEqual([{ text: "hi @Maya", mentions: [maya] }]);
    expect(sentIn("!b").map((e) => e.text)).toEqual(["other room"]);
    expect(JSON.parse(store.get("w4.composerHistory")!)["!a"].sent).toHaveLength(1);
    forgetSent();
    expect(sentIn("!a")).toEqual([]);
    expect(store.has("w4.composerHistory")).toBe(false);
  });

  it("keeps the conversations written in most recently", () => {
    const all = Object.fromEntries([1, 2, 3].map((n) => [`!r${n}`, { at: n, sent: [{ text: "x" }] }]));
    expect(Object.keys(newestRooms(all, 2)).sort()).toEqual(["!r2", "!r3"]);
  });

  it("steps ↑ to older and ↓ back to what you were typing", () => {
    expect(stepHistory(3, null, "up")).toBe(2);
    expect(stepHistory(3, 2, "up")).toBe(1);
    expect(stepHistory(3, 0, "up")).toBeUndefined();
    expect(stepHistory(0, null, "up")).toBeUndefined();
    expect(stepHistory(3, 1, "down")).toBe(2);
    expect(stepHistory(3, 2, "down")).toBeNull();
    expect(stepHistory(3, null, "down")).toBeUndefined();
  });

  it("takes ↑ only on the first line and ↓ only on the last, with nothing selected", () => {
    expect(atHistoryEdge("", 0, 0, "up")).toBe(true);
    expect(atHistoryEdge("one\ntwo", 2, 2, "up")).toBe(true);
    expect(atHistoryEdge("one\ntwo", 5, 5, "up")).toBe(false);
    expect(atHistoryEdge("one\ntwo", 5, 5, "down")).toBe(true);
    expect(atHistoryEdge("one\ntwo", 2, 2, "down")).toBe(false);
    expect(atHistoryEdge("hello", 0, 5, "up")).toBe(false);
  });
});
