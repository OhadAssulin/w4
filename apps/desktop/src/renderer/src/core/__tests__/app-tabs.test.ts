import { describe, expect, it } from "vitest";
import { closeTab, MAX_APP_TABS, openTab, parsePlaces, placeOf, visibleTabs, withPlace } from "../app-tabs";

describe("app tabs", () => {
  it("opens a new app as the last tab and keeps an open one where it is", () => {
    expect(openTab([], "tweets")).toEqual(["tweets"]);
    expect(openTab(["tweets"], "papers")).toEqual(["tweets", "papers"]);
    expect(openTab(["tweets", "papers"], "tweets")).toEqual(["tweets", "papers"]);
  });

  it("closes the oldest tab past the limit", () => {
    const full = Array.from({ length: MAX_APP_TABS }, (_, i) => `app${i}`);
    const next = openTab(full, "new");
    expect(next).toHaveLength(MAX_APP_TABS);
    expect(next[0]).toBe("app1");
    expect(next.at(-1)).toBe("new");
  });

  it("shows the right-hand neighbour after closing the tab that was showing, else the left one", () => {
    expect(closeTab(["a", "b", "c"], "b", "b")).toEqual({ tabs: ["a", "c"], active: "c" });
    expect(closeTab(["a", "b", "c"], "c", "c")).toEqual({ tabs: ["a", "b"], active: "b" });
    expect(closeTab(["a"], "a", "a")).toEqual({ tabs: [], active: null });
  });

  it("leaves the showing tab alone when another one closes", () => {
    expect(closeTab(["a", "b", "c"], "a", "c")).toEqual({ tabs: ["a", "b"], active: "a" });
    expect(closeTab(["a"], "a", "zzz")).toEqual({ tabs: ["a"], active: "a" });
  });

  it("draws only apps still in the conversation, always including the one showing", () => {
    const exists = (id: string) => id !== "gone";
    expect(visibleTabs(["a", "gone", "b"], "a", exists)).toEqual(["a", "b"]);
    expect(visibleTabs(undefined, "a", exists)).toEqual(["a"]);
    expect(visibleTabs(["a"], "b", exists)).toEqual(["a", "b"]);
    expect(visibleTabs(["a"], "gone", exists)).toEqual(["a"]);
  });

  it("puts an app where its agent chose until you move it", () => {
    expect(placeOf({ displayMode: "inline" }, undefined)).toBe("inline");
    expect(placeOf({ displayMode: "panel" }, undefined)).toBe("panel");
    expect(placeOf({ displayMode: "fullscreen" }, undefined)).toBe("panel");
    expect(placeOf({}, undefined)).toBe("panel");
    expect(placeOf({ displayMode: "inline" }, "panel")).toBe("panel");
    expect(placeOf({ displayMode: "panel" }, "inline")).toBe("inline");
  });

  it("remembers moves, the newest last, forgetting the oldest past the limit", () => {
    const one = withPlace({}, "a", "inline");
    expect(withPlace(one, "a", "panel")).toEqual({ a: "panel" });
    const three = withPlace(withPlace(one, "b", "panel", 2), "c", "inline", 2);
    expect(Object.keys(three)).toEqual(["b", "c"]);
    expect(parsePlaces(JSON.stringify({ a: "inline", b: "panel", c: "somewhere", d: 3 }))).toEqual({ a: "inline", b: "panel" });
    expect(parsePlaces("not json")).toEqual({});
    expect(parsePlaces(null)).toEqual({});
  });
});
