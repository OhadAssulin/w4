import { RoomBackgrounds } from "@w4/events";
import { describe, expect, it } from "vitest";
import { BACKGROUNDS, presetById, withBackground } from "../background-presets";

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
