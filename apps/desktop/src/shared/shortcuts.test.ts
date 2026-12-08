import { describe, expect, it } from "vitest";
import { accelerator, chordConflict, chordLabel, defaultBindings, keyName, parseBindings, shortcutFor, usableChord, type Chord } from "./shortcuts";

const NAMES = { "toggle-title-bar": "Show or hide the title bar", "toggle-address-bar": "Show or hide the address bar", "summarize-conversation": "Summarize the conversation" };
const chord = (code: string, mods: Partial<Chord> = {}): Chord => ({ code, meta: false, ctrl: false, alt: false, shift: false, ...mods });

describe("shortcuts", () => {
  it("App AI's summary defaults to ⇧⌘S, and is matched only among the ids asked for", () => {
    const b = defaultBindings(true);
    expect(chordLabel(b["summarize-conversation"]!, true)).toBe("⇧⌘S");
    expect(shortcutFor(b, chord("KeyS", { meta: true, shift: true }))).toBe("summarize-conversation");
    expect(shortcutFor(b, chord("KeyS", { meta: true, shift: true }), ["toggle-title-bar"])).toBeNull();
  });

  it("defaults to ⇧⌘B and ⇧⌘L on a Mac, Ctrl+Shift elsewhere", () => {
    const mac = defaultBindings(true);
    expect(chordLabel(mac["toggle-title-bar"]!, true)).toBe("⇧⌘B");
    expect(chordLabel(mac["toggle-address-bar"]!, true)).toBe("⇧⌘L");
    expect(chordLabel(defaultBindings(false)["toggle-title-bar"]!, false)).toBe("Ctrl+Shift+B");
  });

  it("matches by the physical key and the exact modifiers", () => {
    const b = defaultBindings(true);
    expect(shortcutFor(b, chord("KeyB", { meta: true, shift: true }))).toBe("toggle-title-bar");
    expect(shortcutFor(b, chord("KeyL", { meta: true, shift: true }))).toBe("toggle-address-bar");
    // ⌘L (no ⇧) is W4's "go to the address bar", not this; ⌥⇧⌘B is something else.
    expect(shortcutFor(b, chord("KeyL", { meta: true }))).toBeNull();
    expect(shortcutFor(b, chord("KeyB", { meta: true, shift: true, alt: true }))).toBeNull();
    // Cleared: nothing matches it.
    expect(shortcutFor({ ...b, "toggle-title-bar": null }, chord("KeyB", { meta: true, shift: true }))).toBeNull();
  });

  it("writes chords in Apple's modifier order, and as Electron accelerators", () => {
    const all = chord("BracketLeft", { meta: true, ctrl: true, alt: true, shift: true });
    expect(chordLabel(all, true)).toBe("⌃⌥⇧⌘[");
    expect(accelerator(chord("KeyB", { meta: true, shift: true }), true)).toBe("Shift+Command+B");
    expect(accelerator(chord("ArrowUp", { ctrl: true, alt: true }), false)).toBe("Control+Alt+Up");
    expect(accelerator(chord("Space", { meta: true }), true)).toBeUndefined();
  });

  it("needs ⌘ or Ctrl, and a key a shortcut can use", () => {
    expect(usableChord(chord("KeyB", { meta: true }))).toBe(true);
    expect(usableChord(chord("KeyB", { alt: true, shift: true }))).toBe(false);
    expect(usableChord(chord("Space", { meta: true }))).toBe(false);
    expect(keyName("F12")).toBe("F12");
    expect(keyName("ShiftLeft")).toBeNull();
  });

  it("won't take W4's, the system's or the other shortcut's keys", () => {
    const b = defaultBindings(true);
    expect(chordConflict(chord("KeyT", { meta: true }), true, b, "toggle-title-bar", NAMES)).toBe("⌘T already does “Open a person, agent or website”.");
    expect(chordConflict(chord("KeyC", { meta: true }), true, b, "toggle-title-bar", NAMES)).toMatch(/Copy/);
    expect(chordConflict(chord("Digit4", { ctrl: true }), true, b, "toggle-title-bar", NAMES)).toMatch(/Switch profiles/);
    expect(chordConflict(chord("KeyL", { meta: true, shift: true }), true, b, "toggle-title-bar", NAMES)).toBe("⇧⌘L already does “Show or hide the address bar”.");
    // Its own chord again, or a free one, is fine.
    expect(chordConflict(chord("KeyB", { meta: true, shift: true }), true, b, "toggle-title-bar", NAMES)).toBeNull();
    expect(chordConflict(chord("KeyH", { meta: true, alt: true }), true, b, "toggle-title-bar", NAMES)).toBeNull();
  });

  it("reads stored bindings: valid ones and none (null) kept, the rest W4's", () => {
    const mine = chord("KeyH", { meta: true, alt: true });
    const parsed = parseBindings({ "toggle-title-bar": mine, "toggle-address-bar": null }, true);
    expect(parsed["toggle-title-bar"]).toEqual(mine);
    expect(parsed["toggle-address-bar"]).toBeNull();
    // Junk, an unusable chord, or nothing stored: the defaults.
    expect(parseBindings({ "toggle-title-bar": { code: "KeyB" }, "toggle-address-bar": chord("KeyL") }, true)).toEqual(defaultBindings(true));
    expect(parseBindings("nope", true)).toEqual(defaultBindings(true));
    expect(parseBindings(null, false)).toEqual(defaultBindings(false));
  });
});
