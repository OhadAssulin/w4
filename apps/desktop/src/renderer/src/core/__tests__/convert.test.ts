import { describe, expect, it } from "vitest";
import { applyReplacements, canConvert } from "../convert";
import type { AppItem } from "../types";
import { msg } from "./fixtures";

const HARING = "@agent-haring:w4.local";
const app = (id: string, replaces: string | undefined, senderId = HARING): AppItem =>
  ({ ...msg({ id, key: id, senderId, isAgent: true, ts: Date.UTC(2026, 11, 4, 12) }), kind: "app", card: { title: "Papers" } as never, replaces }) as unknown as AppItem;

describe("convert to inline UI", () => {
  it("shows the app where the agent's message was, and drops the text", () => {
    const ask = msg({ id: "$ask", body: "the last 5 papers?" });
    const text = msg({ id: "$text", senderId: HARING, isAgent: true, body: "1. EmbodiVerse…", ts: Date.UTC(2026, 11, 4, 11) });
    const later = msg({ id: "$later", body: "thanks" });
    const ui = app("$ui", "$text");
    const out = applyReplacements([ask, text, later, ui]);
    expect(out.map((i) => i.id)).toEqual(["$ask", "$ui", "$later"]);
    const moved = out[1] as AppItem;
    expect(moved.replacedText).toBe("1. EmbodiVerse…");
    expect(moved.ts).toBe(text.ts);
  });

  it("only replaces the agent's own words", () => {
    const someone = msg({ id: "$p", body: "my notes" });
    const ui = app("$ui", "$p");
    expect(applyReplacements([someone, ui]).map((i) => i.id)).toEqual(["$p", "$ui"]);
  });

  it("leaves the app where it was posted when the message isn't loaded", () => {
    const ui = app("$ui", "$gone");
    const other = msg({ id: "$x" });
    expect(applyReplacements([other, ui]).map((i) => i.id)).toEqual(["$x", "$ui"]);
  });

  it("takes the first app for a message, once", () => {
    const text = msg({ id: "$text", senderId: HARING, isAgent: true });
    const out = applyReplacements([text, app("$a", "$text"), app("$b", "$text")]);
    expect(out.map((i) => i.id)).toEqual(["$a", "$b"]);
  });

  it("is offered on an agent's sent text, when that agent supports it", () => {
    const text = msg({ id: "$t", senderId: HARING, isAgent: true });
    expect(canConvert(text, ["convert_to_ui"])).toBe(true);
    expect(canConvert(text, [])).toBe(false);
    expect(canConvert(text, undefined)).toBe(false);
    expect(canConvert(msg({ id: "$p" }), ["convert_to_ui"])).toBe(false);
    expect(canConvert({ ...text, status: "sending" }, ["convert_to_ui"])).toBe(false);
    expect(canConvert({ ...text, threadRoot: "$root" }, ["convert_to_ui"])).toBe(false);
    expect(canConvert({ ...text, redacted: true }, ["convert_to_ui"])).toBe(false);
  });
});
