import { describe, expect, it } from "vitest";
import { commandFor, currentBindings, setBindings } from "./shortcuts";

const key = (code: string, k: string, mods: { meta?: boolean; control?: boolean; alt?: boolean; shift?: boolean } = {}, type = "keyDown") => ({
  type,
  key: k,
  code,
  meta: false,
  control: false,
  alt: false,
  shift: false,
  ...mods,
});
const mod = process.platform === "darwin" ? { meta: true } : { control: true };

describe("keys pressed in a website", () => {
  it("Esc leaves W4's full screen, and is the page's otherwise", () => {
    expect(commandFor(key("Escape", "Escape"), true)).toBe("exit-full-screen");
    expect(commandFor(key("Escape", "Escape"), false)).toBeNull();
    expect(commandFor(key("Escape", "Escape", { shift: true }), true)).toBeNull();
    expect(commandFor(key("Escape", "Escape", {}, "keyUp"), true)).toBeNull();
  });

  it("your shortcuts, as you set them", () => {
    expect(commandFor(key("KeyB", "B", { ...mod, shift: true }), false)).toBe("toggle-title-bar");
    expect(commandFor(key("KeyL", "L", { ...mod, shift: true }), false)).toBe("toggle-address-bar");
    expect(commandFor(key("KeyL", "l", mod), false)).toBeNull();
    const before = currentBindings();
    setBindings({ "toggle-title-bar": { code: "KeyH", meta: mod.meta ?? false, ctrl: mod.control ?? false, alt: true, shift: false } });
    // With ⌥ the key is "˙" on a Mac: the physical key still matches.
    expect(commandFor(key("KeyH", "˙", { ...mod, alt: true }), false)).toBe("toggle-title-bar");
    expect(commandFor(key("KeyB", "B", { ...mod, shift: true }), false)).toBeNull();
    // App AI's ⇧⌘S acts on conversations: a website keeps it.
    expect(commandFor(key("KeyS", "S", { ...mod, shift: true }), false)).toBeNull();
    // Junk from the UI: ignored, the defaults stand.
    setBindings({ "toggle-title-bar": { code: 42 } });
    expect(currentBindings()).toEqual(before);
  });
});
