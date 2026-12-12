import { BACKGROUND_PRESET_IDS, RoomBackgrounds } from "@w4/events";
import { describe, expect, it } from "vitest";
import { BACKGROUNDS, effectiveBackground, presetById, withBackground } from "../background-presets";

describe("conversation backgrounds", () => {
  it("sets and clears one conversation's background, leaving the others", () => {
    const all = withBackground({ "!b": "dots" }, "!a", "dawn");
    expect(all).toEqual({ "!a": "dawn", "!b": "dots" });
    expect(withBackground(all, "!a", null)).toEqual({ "!b": "dots" });
    expect(withBackground(all, "!a", "mxc://w4/pic")["!a"]).toBe("mxc://w4/pic");
    expect(RoomBackgrounds.safeParse(all).success).toBe(true);
  });
  it("has presets that work in light and dark (mixed with the theme's background)", () => {
    expect(new Set(BACKGROUNDS.map((b) => b.id)).size).toBe(BACKGROUNDS.length);
    for (const b of BACKGROUNDS) expect(b.css).toContain("var(--w4-bg)");
    expect(presetById("dots")?.label).toBe("Dots");
    expect(presetById("mxc://w4/pic")).toBeUndefined();
  });
});

describe("the conversation's background for everyone", () => {
  it("draws yours first, then the conversation's, and 'none' turns it off for you", () => {
    expect(effectiveBackground(undefined, "dawn")).toEqual({ value: "dawn", source: "room" });
    expect(effectiveBackground("dots", "dawn")).toEqual({ value: "dots", source: "mine" });
    expect(effectiveBackground("none", "dawn")).toBeNull();
    expect(effectiveBackground(undefined, undefined)).toBeNull();
    expect(effectiveBackground(undefined, "mxc://w4.local/abc")).toEqual({ value: "mxc://w4.local/abc", source: "room" });
  });

  it("ignores a background W4 can't draw (an agent's typo)", () => {
    expect(effectiveBackground(undefined, "knicks-orange")).toBeNull();
    expect(effectiveBackground(undefined, "https://example.com/a.png")).toBeNull();
  });

  it("knows the same presets agents can pick", () => {
    expect(BACKGROUNDS.map((b) => b.id)).toEqual([...BACKGROUND_PRESET_IDS]);
  });
});
