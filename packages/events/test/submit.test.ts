import { describe, expect, it } from "vitest";
import { HOST_TOOLS, MAX_SUBMIT_BYTES, SubmitArgs, SubmitResult } from "../src/index.js";

describe("w4_submit", () => {
  it("is a host tool", () => {
    expect(HOST_TOOLS.SUBMIT).toBe("w4_submit");
  });
  it("accepts text, numbers, switches and picked options", () => {
    const a = SubmitArgs.parse({ values: { name: "Dana", age: 31, ok: true, traits: ["curious", "calm"], none: null }, summary: "Name: Dana" });
    expect(a.values.traits).toEqual(["curious", "calm"]);
  });
  it("refuses objects as values and answers that are too long", () => {
    expect(SubmitArgs.safeParse({ values: { nested: { a: 1 } } }).success).toBe(false);
    const long = Array.from({ length: 20 }, (_, i) => [`q${i}`, "x".repeat(1000)]);
    expect(SubmitArgs.safeParse({ values: Object.fromEntries(long) }).success).toBe(false);
    expect(MAX_SUBMIT_BYTES).toBeGreaterThan(4000);
  });
  it("describes a result with scored items, or one that went to the chat", () => {
    expect(SubmitResult.parse({ title: "The curious organiser", items: [{ label: "Openness", score: 78 }] }).items?.[0]?.score).toBe(78);
    expect(SubmitResult.safeParse({ items: [{ label: "Openness", score: 140 }] }).success).toBe(false);
    expect(SubmitResult.parse({ inChat: true }).inChat).toBe(true);
  });
});
