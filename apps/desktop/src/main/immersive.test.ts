import { describe, expect, it } from "vitest";
import { Immersive, type FullScreenWindow } from "./immersive";

/** A window whose full screen changes at once (a real one animates; the order is the same). */
function fakeWindow(fullScreen = false, visible = true) {
  const state = { fullScreen, visible, calls: [] as boolean[] };
  let onLeave = () => {};
  const win: FullScreenWindow = {
    isVisible: () => state.visible,
    isFullScreen: () => state.fullScreen,
    setFullScreen: (on) => {
      state.calls.push(on);
      const left = state.fullScreen && !on;
      state.fullScreen = on;
      if (left) onLeave();
    },
    on: (_event, listener) => {
      onLeave = listener;
    },
  };
  /** The green button (or ⌃⌘F): out of full screen, not through W4. */
  const leaveBySystem = () => {
    state.fullScreen = false;
    onLeave();
  };
  return { win, state, leaveBySystem };
}

describe("W4's full screen", () => {
  it("puts the window in full screen and takes it out again", () => {
    const { win, state } = fakeWindow(false);
    const immersive = new Immersive(win);
    immersive.set(true);
    expect(state.fullScreen).toBe(true);
    expect(immersive.active).toBe(true);
    immersive.set(false);
    expect(state.fullScreen).toBe(false);
    expect(immersive.active).toBe(false);
  });

  it("leaves the window in the full screen you put it in (the bug: exiting a website's full screen left W4's)", () => {
    const { win, state } = fakeWindow(true);
    const immersive = new Immersive(win);
    immersive.set(true);
    immersive.set(false);
    expect(state.fullScreen).toBe(true);
    expect(state.calls).toEqual([]);
  });

  it("ends when the window leaves full screen some other way, and then doesn't touch it", () => {
    const { win, state, leaveBySystem } = fakeWindow(false);
    const immersive = new Immersive(win);
    immersive.set(true);
    leaveBySystem();
    expect(immersive.active).toBe(false);
    immersive.set(false);
    expect(state.calls).toEqual([true]);
  });

  it("keeps a hidden window (the screenshot harness) as it is", () => {
    const { win, state } = fakeWindow(false, false);
    const immersive = new Immersive(win);
    immersive.set(true);
    expect(immersive.active).toBe(true);
    immersive.set(false);
    expect(state.calls).toEqual([]);
  });

  it("asking twice changes nothing", () => {
    const { win, state } = fakeWindow(false);
    const immersive = new Immersive(win);
    immersive.set(true);
    immersive.set(true);
    immersive.set(false);
    immersive.set(false);
    expect(state.calls).toEqual([true, false]);
  });
});
