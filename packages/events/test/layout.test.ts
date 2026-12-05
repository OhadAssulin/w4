import { describe, expect, it } from "vitest";
import {
  addArea,
  creatorsOf,
  findArea,
  LAYOUT_EDIT_LEVEL,
  layoutAreas,
  layoutLevel,
  layoutProblem,
  LayoutSite,
  mayEditLayout,
  mayGrantLayout,
  removeArea,
  RoomLayout,
  setAreaHeader,
  setSplitSizes,
  showsHeader,
  singleChatLayout,
  splitArea,
  swapAreas,
  Topic,
  updateArea,
  withLayoutEditor,
  type LayoutSplit,
} from "../src/index.js";

const kinds = (l: RoomLayout) => layoutAreas(l).map((a) => `${a.kind}${a.ref ? `:${a.ref}` : ""}`);

describe("room layouts: shape", () => {
  it("splits the conversation: beside it, then below the new area", () => {
    let l = singleChatLayout();
    l = splitArea(l, "main", "row", { id: "web", kind: "website", ref: "$site" });
    l = splitArea(l, "web", "column", { id: "app", kind: "app", ref: "$app" });
    expect(kinds(l)).toEqual(["chat", "website:$site", "app:$app"]);
    const root = l.root as LayoutSplit;
    expect(root.dir).toBe("row");
    expect((root.children[1] as LayoutSplit).dir).toBe("column");
    expect(l.rev).toBe(2);
    expect(RoomLayout.safeParse(l).success).toBe(true);
  });

  it("a split in the same direction gains a sibling instead of nesting, sharing the area's room", () => {
    let l = splitArea(singleChatLayout(), "main", "row", { id: "b", kind: "chat", ref: "$topic" });
    l = splitArea(l, "b", "row", { id: "c", kind: "app", ref: "$app" });
    const root = l.root as LayoutSplit;
    expect(root.children.map((c) => c.id)).toEqual(["main", "b", "c"]);
    expect(root.sizes).toEqual([500, 250, 250]);
  });

  it("removing an area gives its room back; a split left with one part becomes that part", () => {
    let l = splitArea(singleChatLayout(), "main", "row", { id: "b", kind: "app", ref: "$app" });
    l = splitArea(l, "b", "column", { id: "c", kind: "website", ref: "$site" });
    l = removeArea(l, "c");
    expect(l.root.type).toBe("split");
    expect((l.root as LayoutSplit).children.map((c) => c.type)).toEqual(["area", "area"]);
    l = removeArea(l, "b");
    expect(l.root).toEqual({ type: "area", id: "main", kind: "chat" });
    // The last area stays.
    expect(removeArea(l, "main")).toBe(l);
  });

  it("changes what an area shows, resizes, adds and swaps", () => {
    let l = splitArea(singleChatLayout(), "main", "row", { id: "b", kind: "chat" });
    l = updateArea(l, "b", { kind: "app", ref: "$app" });
    expect(findArea(l, "b")).toEqual({ type: "area", id: "b", kind: "app", ref: "$app" });
    const split = l.root as LayoutSplit;
    l = setSplitSizes(l, split.id, [3, 1]);
    expect((l.root as LayoutSplit).sizes).toEqual([750, 250]);
    l = setSplitSizes(l, split.id, [1, 0]);
    expect((l.root as LayoutSplit).sizes[1]).toBeGreaterThanOrEqual(90);
    // Matrix events allow whole numbers only.
    expect((l.root as LayoutSplit).sizes.every(Number.isInteger)).toBe(true);
    l = addArea(l, { kind: "website", ref: "$site" });
    expect(kinds(l)).toEqual(["chat", "app:$app", "website:$site"]);
    l = swapAreas(l, "main", "b");
    expect(kinds(l)).toEqual(["app:$app", "chat", "website:$site"]);
  });

  it("refuses too many areas, too deep, too many websites, or an app without its card", () => {
    let l = singleChatLayout();
    for (let i = 0; i < 5; i++) l = addArea(l, { kind: "chat", ref: `$t${i}` });
    expect(layoutProblem(l)).toBeNull();
    expect(layoutProblem(addArea(l, { kind: "chat" }))).toMatch(/at most 6 areas/);
    let deep = singleChatLayout();
    deep = splitArea(deep, "main", "row", { id: "b", kind: "chat" });
    deep = splitArea(deep, "b", "column", { id: "c", kind: "chat" });
    deep = splitArea(deep, "c", "row", { id: "d", kind: "chat" });
    expect(layoutProblem(deep)).toBeNull();
    expect(layoutProblem(splitArea(deep, "d", "column", { id: "e", kind: "chat" }))).toMatch(/deep/);
    let sites = singleChatLayout();
    for (let i = 0; i < 4; i++) sites = addArea(sites, { kind: "website", ref: `$s${i}` });
    expect(layoutProblem(sites)).toMatch(/websites/);
    expect(layoutProblem(addArea(singleChatLayout(), { kind: "app" }))).toMatch(/needs what it shows/);
    expect(RoomLayout.safeParse({ version: 1, root: { type: "area", id: "x y", kind: "chat" } }).success).toBe(false);
  });

  it("checks the encrypted parts: a website's page and a topic's title", () => {
    expect(LayoutSite.safeParse({ area: "web", url: "https://example.com/a" }).success).toBe(true);
    expect(LayoutSite.safeParse({ area: "web", url: "javascript:alert(1)" }).success).toBe(false);
    expect(Topic.safeParse({ title: "  Budget " }).data).toEqual({ title: "Budget" });
    expect(Topic.safeParse({ title: "" }).success).toBe(false);
  });
});

describe("room layouts: who may change them", () => {
  const pl = { users: { "@alex:w4": 100, "@mod:w4": 50 }, users_default: 0, events: { "w4.layout": 25, "m.room.power_levels": 100 }, state_default: 50 };

  it("the creator (and moderators) may; others may once granted", () => {
    expect(mayEditLayout(pl, "@alex:w4")).toBe(true);
    expect(mayEditLayout(pl, "@mod:w4")).toBe(true);
    expect(mayEditLayout(pl, "@ben:w4")).toBe(false);
    const granted = withLayoutEditor(pl, "@ben:w4", true);
    expect(granted.users?.["@ben:w4"]).toBe(LAYOUT_EDIT_LEVEL);
    expect(mayEditLayout(granted, "@ben:w4")).toBe(true);
    expect(mayEditLayout(withLayoutEditor(granted, "@ben:w4", false), "@ben:w4")).toBe(false);
  });

  it("granting never lowers anyone, revoking leaves moderators and admins alone", () => {
    expect(withLayoutEditor(pl, "@mod:w4", true).users?.["@mod:w4"]).toBe(50);
    expect(withLayoutEditor(pl, "@mod:w4", false).users?.["@mod:w4"]).toBe(50);
    expect(withLayoutEditor(pl, "@alex:w4", false).users?.["@alex:w4"]).toBe(100);
  });

  it("rooms from before layouts: the state default applies until the entry is added", () => {
    const old = { users: { "@alex:w4": 100 }, state_default: 50 };
    expect(layoutLevel(old)).toBe(50);
    const added = withLayoutEditor(old, "@agent-noa:w4", true);
    expect(layoutLevel(added)).toBe(LAYOUT_EDIT_LEVEL);
    expect(mayEditLayout(added, "@agent-noa:w4")).toBe(true);
    expect(mayGrantLayout(added, "@alex:w4")).toBe(true);
    expect(mayGrantLayout(added, "@agent-noa:w4")).toBe(false);
  });
});

describe("room layouts: room version 12 creators", () => {
  const create = (v: string, extra?: string[]) => ({ sender: "@alex:w4", content: { room_version: v, ...(extra ? { additional_creators: extra } : {}) } });

  it("creators of v12 rooms may edit and grant without being listed", () => {
    const pl = { users: {}, events: { "w4.layout": 25, "m.room.power_levels": 100 } };
    const creators = creatorsOf(create("12", ["@dana:w4"]));
    expect(creators).toEqual(["@alex:w4", "@dana:w4"]);
    expect(mayEditLayout(pl, "@alex:w4", creators)).toBe(true);
    expect(mayGrantLayout(pl, "@dana:w4", creators)).toBe(true);
    expect(mayEditLayout(pl, "@ben:w4", creators)).toBe(false);
  });

  it("older versions list the creator in the power levels instead", () => {
    expect(creatorsOf(create("10"))).toEqual([]);
    expect(creatorsOf(create("org.matrix.hydra.11"))).toEqual(["@alex:w4"]);
    expect(creatorsOf(null)).toEqual([]);
  });
});

describe("room layouts: headers", () => {
  const three = () => splitArea(splitArea(singleChatLayout(), "main", "row", { id: "web", kind: "website", ref: "$site" }), "web", "column", { id: "t", kind: "chat", ref: "$topic" });

  it("the conversation never has one; the rest do until an editor hides it, for everyone", () => {
    let l = three();
    expect(layoutAreas(l).map(showsHeader)).toEqual([false, true, true]);
    l = setAreaHeader(l, "web", false);
    expect(findArea(l, "web")?.header).toBe(false);
    expect(RoomLayout.parse(JSON.parse(JSON.stringify(l))).root).toEqual(l.root);
    expect(layoutAreas(l).map(showsHeader)).toEqual([false, false, true]);
    l = setAreaHeader(l, "web", true);
    expect(findArea(l, "web")).not.toHaveProperty("header");
  });

  it("stays when the area shows something else, and moves with what it shows", () => {
    let l = setAreaHeader(three(), "web", false);
    l = updateArea(l, "web", { kind: "website", ref: "$next" });
    expect(findArea(l, "web")).toMatchObject({ ref: "$next", header: false });
    l = swapAreas(l, "web", "t");
    expect(findArea(l, "t")).toMatchObject({ kind: "website", header: false });
    expect(findArea(l, "web")).not.toHaveProperty("header");
  });

  it("can be off from the start (agents placing an app)", () => {
    const l = addArea(three(), { kind: "app", ref: "$app", header: false });
    expect(layoutAreas(l).at(-1)).toMatchObject({ kind: "app", header: false });
  });
});
