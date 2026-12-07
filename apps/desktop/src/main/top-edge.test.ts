import { describe, expect, it, vi } from "vitest";

// The screen module is only the real cursor's source; tests pass their own.
vi.mock("electron", () => ({ screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) } }));
const { atTopEdge, TopEdgeWatch } = await import("./top-edge");

/** A window whose content starts at (100, 50) on the screen. */
function fakeWindow(focused = true) {
  const sent: string[] = [];
  const win = {
    isDestroyed: () => false,
    isVisible: () => true,
    isFocused: () => focused,
    getContentBounds: () => ({ x: 100, y: 50, width: 1200, height: 800 }),
    webContents: { send: (channel: string) => void sent.push(channel) },
  };
  return { win, sent };
}

/** A website column: right of a 300 px sidebar, at the top of the window. */
const ZONE = { x: 300, y: 0, width: 900 };

describe("the cursor at a website's top edge", () => {
  it("counts the top few pixels of the column, and a little above (pushed against the screen's top)", () => {
    const content = { x: 100, y: 50 };
    expect(atTopEdge({ x: 700, y: 50 }, content, ZONE)).toBe(true);
    expect(atTopEdge({ x: 700, y: 58 }, content, ZONE)).toBe(true);
    expect(atTopEdge({ x: 700, y: 48 }, content, ZONE)).toBe(true);
    expect(atTopEdge({ x: 700, y: 59 }, content, ZONE)).toBe(false);
    // Over the sidebar, or past the window's right side: not the website's.
    expect(atTopEdge({ x: 350, y: 50 }, content, ZONE)).toBe(false);
    expect(atTopEdge({ x: 1350, y: 50 }, content, ZONE)).toBe(false);
  });

  it("tells the UI once when the cursor gets there, and again only after it left", () => {
    const { win, sent } = fakeWindow();
    let cursor = { x: 700, y: 400 };
    const watch = new TopEdgeWatch(win, () => cursor);
    watch.watch(ZONE);
    watch.tick();
    expect(sent).toEqual([]);
    cursor = { x: 700, y: 52 };
    watch.tick();
    watch.tick();
    expect(sent).toEqual(["pages:top-edge"]);
    cursor = { x: 700, y: 300 };
    watch.tick();
    cursor = { x: 900, y: 51 };
    watch.tick();
    expect(sent).toEqual(["pages:top-edge", "pages:top-edge"]);
    watch.watch(null);
  });

  it("not while another window has the focus, nor once it stopped watching", () => {
    const { win, sent } = fakeWindow(false);
    const watch = new TopEdgeWatch(win, () => ({ x: 700, y: 52 }));
    watch.watch(ZONE);
    watch.tick();
    expect(sent).toEqual([]);
    const focused = fakeWindow(true);
    const other = new TopEdgeWatch(focused.win, () => ({ x: 700, y: 52 }));
    other.watch(ZONE);
    other.watch(null);
    other.tick();
    expect(focused.sent).toEqual([]);
    watch.watch(null);
  });

  it("the harness's cursor, in the UI's coordinates", () => {
    const { win, sent } = fakeWindow(false);
    const watch = new TopEdgeWatch(win, () => ({ x: 0, y: 0 }));
    watch.watch(ZONE);
    watch.simulate({ x: 600, y: 2 });
    expect(sent).toEqual(["pages:top-edge"]);
    watch.simulate(null);
    watch.watch(null);
  });
});
