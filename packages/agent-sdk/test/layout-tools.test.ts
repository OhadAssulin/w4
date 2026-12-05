import { layoutAreas, RoomLayout, singleChatLayout, W4 } from "@w4/events";
import { describe, expect, it } from "vitest";
import type { AgentCore } from "../src/core.js";
import { RoomHandle } from "../src/room/handle.js";
import { LayoutChangeError, LayoutPermissionError } from "../src/room/layout.js";
import { layoutTools } from "../src/tools/layout-tools.js";
import type { RoomInfo } from "../src/types.js";

/** A room the agent may (or may not) arrange: its layout state, and the events it sent. */
function room(opts: { layout?: RoomLayout | null; canEdit?: boolean } = {}) {
  let layout = opts.layout ?? null;
  const events = new Map<string, { type: string; content: Record<string, unknown> }>();
  let n = 0;
  const core = {
    rooms: { info: async () => ({ layout, canEditLayout: opts.canEdit ?? true }) as RoomInfo, invalidate: () => undefined },
    client: {
      sendStateEvent: async (_r: string, type: string, _k: string, content: Record<string, unknown>) => {
        if (type === W4.LAYOUT) layout = Object.keys(content).length ? RoomLayout.parse(content) : null;
        return "$state";
      },
      sendEvent: async (_r: string, type: string, content: Record<string, unknown>) => {
        const id = `$e${++n}`;
        events.set(id, { type, content });
        return id;
      },
      getRawEvent: async (_r: string, id: string) => ({ event_id: id, sender: "@agent:w4.test", origin_server_ts: 0, ...events.get(id) }),
    },
  } as unknown as AgentCore;
  return { h: new RoomHandle(core, "!r"), events, layout: () => layout };
}

const tool = (name: string) => layoutTools().find((t) => t.name === name)!;

describe("agents arranging a room's layout", () => {
  it("starts a layout with a website beside the conversation, its page an encrypted event", async () => {
    const r = room();
    const id = await r.h.addWebsite("https://www.nba.com/", { create: true, title: "NBA" });
    const area = layoutAreas(r.layout()).find((a) => a.id === id)!;
    expect(area.kind).toBe("website");
    expect(r.events.get(area.ref!)).toEqual({ type: W4.LAYOUT_SITE, content: { area: id, url: "https://www.nba.com/", title: "NBA" } });
    expect(layoutAreas(r.layout()).map((a) => a.kind)).toEqual(["chat", "website"]);
  });

  it("doesn't split a conversation without being asked to start a layout", async () => {
    const r = room();
    await expect(r.h.addWebsite("https://example.com")).rejects.toBeInstanceOf(LayoutChangeError);
    expect(r.events.size).toBe(0);
    expect(await r.h.placeInLayout({ kind: "app", ref: "$app" })).toBeNull();
  });

  it("a topic below an area, an app without a header, then moving the website", async () => {
    const r = room({ layout: singleChatLayout() });
    const web = await r.h.addWebsite("https://a.example/", {});
    const { areaId, topicEventId } = await r.h.addTopic("Budget", { beside: web, dir: "column" });
    expect(r.events.get(topicEventId)?.content).toMatchObject({ msgtype: "m.notice", body: "Topic: Budget", [W4.TOPIC_KEY]: { title: "Budget" } });
    const app = await r.h.placeInLayout({ kind: "app", ref: "$app" }, { header: false });
    expect(layoutAreas(r.layout()).find((a) => a.id === app)?.header).toBe(false);
    await r.h.navigateWebsite(web, "https://b.example/");
    const moved = layoutAreas(r.layout()).find((a) => a.id === web)!;
    expect((r.events.get(moved.ref!)?.content as { url: string }).url).toBe("https://b.example/");
    const d = await r.h.describeLayout();
    expect(d.areas.map((a) => a.shows)).toEqual(["the conversation", "website https://b.example/", `topic "Budget" (topicEventId ${topicEventId})`, "an app (appEventId $app)"]);
    expect(d.text).toContain(`area ${areaId}: topic "Budget"`);
    expect(d.text).toContain("header hidden");
  });

  it("refuses what doesn't fit and pages that aren't web addresses, before sending anything", async () => {
    const r = room({ layout: singleChatLayout() });
    for (let i = 0; i < 3; i++) await r.h.addWebsite(`https://s${i}.example/`, {});
    const sent = r.events.size;
    await expect(r.h.addWebsite("https://s4.example/", {})).rejects.toThrow(/at most 3 websites/);
    await expect(r.h.navigateWebsite("main", "javascript:alert(1)")).rejects.toThrow(/isn't a web address|at most 3 websites/);
    expect(r.events.size).toBe(sent);
  });

  it("without the permission, says how to get it", async () => {
    const r = room({ layout: singleChatLayout(), canEdit: false });
    await expect(r.h.addTopic("Venue", {})).rejects.toBeInstanceOf(LayoutPermissionError);
    expect(await tool("get_layout").run(r.h, {})).toContain("You may not change the layout");
  });
});

describe("the layout tools a model calls", () => {
  it("add a website (starting a layout), hide its header, then clear the layout", async () => {
    const r = room();
    const added = await tool("add_website_to_layout").run(r.h, { url: "https://www.nba.com/" });
    const id = /as area (\w+)/.exec(added)?.[1] ?? "";
    expect(added).toContain("website https://www.nba.com/");
    expect(await tool("set_area_header").run(r.h, { areaId: id, show: false })).toContain("header hidden");
    expect(await tool("change_area").run(r.h, { areaId: id, show: "app", ref: "$app" })).toContain("appEventId $app");
    await expect(tool("change_area").run(r.h, { areaId: id, show: "topic" })).rejects.toThrow(/topicEventId/);
    expect(await tool("remove_from_layout").run(r.h, { areaId: id })).toContain("the conversation");
    await tool("clear_layout").run(r.h, {});
    expect(r.layout()).toBeNull();
    expect(await tool("get_layout").run(r.h, {})).toContain("No layout");
  });

  it("check their arguments", async () => {
    const r = room();
    await expect(tool("navigate_website").run(r.h, { url: "https://x.example" })).rejects.toThrow();
    expect(layoutTools().map((t) => t.name)).toEqual([
      "get_layout",
      "add_website_to_layout",
      "navigate_website",
      "add_topic_to_layout",
      "add_app_to_layout",
      "change_area",
      "set_area_header",
      "remove_from_layout",
      "clear_layout",
    ]);
  });
});
