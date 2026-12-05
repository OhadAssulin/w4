import { addArea, singleChatLayout, splitArea, type LayoutSplit } from "@w4/events";
import { describe, expect, it } from "vitest";
import { pruneLocalSizes, sizesFor } from "../layout/local-sizes";
import { acceptedSite, areaTitle, hostOf, inLayout, toWebUrl, topicsOf } from "../layout/layout-names";
import type { RoomTimeline } from "../types";
import { msg } from "./fixtures";

const timeline = (patch: Partial<RoomTimeline>): RoomTimeline => ({
  items: [],
  canPaginate: false,
  paginating: false,
  appStates: {},
  mandates: [],
  spends: [],
  agentModes: {},
  agentCapabilities: {},
  threads: {},
  sites: {},
  loaded: true,
  ...patch,
});

describe("room layouts: your sizes", () => {
  const layout = splitArea(singleChatLayout(), "main", "row", { id: "b", kind: "chat", ref: "$t" });
  const split = layout.root as LayoutSplit;

  it("yours while they fit the split, else the room's", () => {
    expect(sizesFor(split, { [split.id]: [0.7, 0.3] })).toEqual([0.7, 0.3]);
    expect(sizesFor(split, { [split.id]: [1, 0, 0] })).toEqual(split.sizes);
    expect(sizesFor(split, {})).toEqual(split.sizes);
  });

  it("forgets yours when the split is gone or has more parts now", () => {
    const mine = { [split.id]: [0.7, 0.3], gone: [0.5, 0.5] };
    expect(pruneLocalSizes(mine, layout)).toEqual({ [split.id]: [0.7, 0.3] });
    const three = splitArea(layout, "b", "row", { id: "c", kind: "chat", ref: "$u" });
    expect(pruneLocalSizes(mine, three)).toEqual({});
    expect(pruneLocalSizes(mine, null)).toEqual({});
  });
});

describe("room layouts: names", () => {
  it("names areas by what they show", () => {
    const topic = { ...msg({ id: "$t", body: "Topic: Budget" }), topic: "Budget" };
    const t = timeline({
      items: [topic],
      sites: { $s: { area: "web", url: "https://www.example.com/a", sender: "@a:w4", senderName: "Alex", ts: 1 } },
    });
    expect(topicsOf(t)).toEqual([{ id: "$t", title: "Budget" }]);
    expect(areaTitle({ type: "area", id: "main", kind: "chat" }, t)).toBe("Conversation");
    expect(areaTitle({ type: "area", id: "b", kind: "chat", ref: "$t" }, t)).toBe("Budget");
    expect(areaTitle({ type: "area", id: "w", kind: "website", ref: "$s" }, t)).toBe("example.com");
    expect(areaTitle({ type: "area", id: "x", kind: "app", ref: "$gone" }, t)).toBe("App");
  });

  it("knows what's in it, and reads typed addresses", () => {
    const l = addArea(singleChatLayout(), { kind: "app", ref: "$app" });
    expect(inLayout(l, "app", "$app")).toBe(true);
    expect(inLayout(l, "app", "$other")).toBe(false);
    expect(toWebUrl("example.com")).toBe("https://example.com");
    expect(toWebUrl("localhost:5173/x")).toBe("http://localhost:5173/x");
    expect(toWebUrl("http://a.test/")).toBe("http://a.test/");
    expect(toWebUrl("best pizza")).toMatch(/^https:\/\/duckduckgo\.com\/\?q=best%20pizza$/);
    expect(hostOf("https://www.w4.example/x")).toBe("w4.example");
  });
});

describe("room layouts: website pages", () => {
  const pl = { users: { "@ben:w4": 25 }, events: { "w4.layout": 25 } };
  const page = { area: "web", url: "https://example.com/" };

  it("count only from someone who may change the layout", () => {
    expect(acceptedSite(page, "@ben:w4", pl, [])).toEqual(page);
    expect(acceptedSite(page, "@alex:w4", pl, ["@alex:w4"])).toEqual(page);
    expect(acceptedSite(page, "@mallory:w4", pl, [])).toBeNull();
    expect(acceptedSite({ area: "web", url: "javascript:alert(1)" }, "@ben:w4", pl, [])).toBeNull();
  });
});
