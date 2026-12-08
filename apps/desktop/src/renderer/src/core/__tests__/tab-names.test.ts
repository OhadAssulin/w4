import type { Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { addApp, closeApps } from "../sidebar-apps";
import { MAX_TAB_NAME, nameOf, setTabName } from "../tab-names";

const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };

describe("your names for sidebar tabs", () => {
  it("show instead of their own, until you reset them", () => {
    const s = setTabName(base, "!r", "  Family  ");
    expect(s.titles).toEqual({ "!r": "Family" });
    expect(nameOf(s.titles, "!r", "Room")).toBe("Family");
    expect(nameOf(s.titles, "!other", "Other")).toBe("Other");
    expect(setTabName(s, "!r", null).titles).toEqual({});
    expect(setTabName(s, "!r", "   ").titles).toEqual({});
  });
  it("save nothing when nothing changes, and stay short", () => {
    const s = setTabName(base, "site:https://mail.example/", "Mail");
    expect(setTabName(s, "site:https://mail.example/", "Mail")).toBe(s);
    expect(setTabName(base, "!r", null)).toBe(base);
    expect(setTabName(base, "!r", "x".repeat(200)).titles?.["!r"]).toHaveLength(MAX_TAB_NAME);
  });
  it("go with an app tab when you close it", () => {
    const s = setTabName(addApp(base, { roomId: "!r", eventId: "$a", title: "Shortlist", profile: "personal" }, 1), "app:$a", "Guitars");
    expect(closeApps(s, ["app:$a"]).titles).toEqual({});
  });
});
