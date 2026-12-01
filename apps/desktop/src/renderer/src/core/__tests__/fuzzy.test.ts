import { describe, expect, it } from "vitest";
import { fuzzyScore, looksLikeUrl, rank } from "../fuzzy";

describe("fuzzy", () => {
  it("prefers prefix, then word start, then subsequence", () => {
    expect(fuzzyScore("Weekend crew", "week")).toBeGreaterThan(fuzzyScore("My next guitar", "g"));
    expect(fuzzyScore("My next guitar", "guit")).toBeGreaterThan(fuzzyScore("Quantum Weekly", "qwk"));
    expect(fuzzyScore("Quantum Weekly", "xyz")).toBe(0);
    expect(rank(["Mom", "Weekend crew", "TV shortlist"], "wc", (s) => s)).toEqual(["Weekend crew"]);
  });
  it("recognises URLs", () => {
    expect(looksLikeUrl("fieldnotes.example")).toBe(true);
    expect(looksLikeUrl("https://x.y/z")).toBe(true);
    expect(looksLikeUrl("weekend plans")).toBe(false);
  });
});
