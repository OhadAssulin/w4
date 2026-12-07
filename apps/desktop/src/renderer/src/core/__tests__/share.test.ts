import { describe, expect, it } from "vitest";
import { share, shareByKey } from "../matrix/share";

describe("share", () => {
  it("keeps the previous value when the contents are equal", () => {
    const prev = { a: 1, b: [1, { c: "x" }], d: null, e: undefined };
    const next = { a: 1, b: [1, { c: "x" }], d: null, e: undefined };
    expect(share(prev, next)).toBe(prev);
  });

  it("returns new data equal to next, reusing the parts that didn't change", () => {
    const prev = { same: { x: [1, 2] }, changed: { y: 1 } };
    const next = { same: { x: [1, 2] }, changed: { y: 2 } };
    const out = share(prev, next);
    expect(out).not.toBe(prev);
    expect(out).toEqual(next);
    expect(out.same).toBe(prev.same);
    expect(out.changed).not.toBe(prev.changed);
  });

  it("treats a different key order, a new key or a missing key as a change", () => {
    expect(share({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual({ b: 2, a: 1 });
    expect(Object.keys(share({ a: 1, b: 2 }, { b: 2, a: 1 }))).toEqual(["b", "a"]);
    const prev = { a: 1 } as Record<string, number | undefined>;
    expect(share(prev, { a: 1, b: undefined })).not.toBe(prev);
    expect(share({ a: 1, b: 2 } as Record<string, number>, { a: 1 })).toEqual({ a: 1 });
  });

  it("handles arrays of different lengths", () => {
    const prev = [{ id: 1 }, { id: 2 }];
    const longer = share(prev, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(longer).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(longer[0]).toBe(prev[0]);
    expect(share(prev, [{ id: 1 }])).toEqual([{ id: 1 }]);
  });

  it("only compares plain data; other objects are taken from next", () => {
    const prevDate = new Date(0);
    const nextDate = new Date(0);
    expect(share(prevDate, nextDate)).toBe(nextDate);
    const prevMap = new Map([["a", 1]]);
    const nextMap = new Map([["a", 1]]);
    expect(share({ m: prevMap }, { m: nextMap }).m).toBe(nextMap);
  });

  it("keeps a null-prototype object's prototype", () => {
    const prev = Object.assign(Object.create(null) as Record<string, number>, { a: 1 });
    const next = Object.assign(Object.create(null) as Record<string, number>, { a: 2 });
    expect(Object.getPrototypeOf(share(prev, next))).toBeNull();
  });

  it("leaves an own __proto__ key alone", () => {
    const next = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}') as Record<string, unknown>;
    const out = share(JSON.parse('{"a": 1}') as Record<string, unknown>, next);
    expect(out).toBe(next);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("shareByKey", () => {
  it("reuses unchanged items by key and always returns a new array", () => {
    const prev = [
      { key: "a", body: "hi" },
      { key: "b", body: "yo" },
    ];
    const next = [
      { key: "b", body: "yo" },
      { key: "c", body: "new" },
      { key: "a", body: "edited" },
    ];
    const out = shareByKey(prev, next);
    expect(out).not.toBe(prev);
    expect(out).toEqual(next);
    expect(out[0]).toBe(prev[1]);
    expect(out[1]).toBe(next[1]);
    expect(out[2]).not.toBe(prev[0]);
    const same = shareByKey(prev, prev.map((i) => ({ ...i })));
    expect(same).not.toBe(prev);
    expect(same[0]).toBe(prev[0]);
  });
});
