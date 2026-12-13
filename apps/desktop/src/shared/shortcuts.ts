// The shortcuts you can change (Settings → Shortcuts): showing or hiding the
// title bar, and websites' address bar. A chord is a physical key
// (KeyboardEvent.code, so it's the same key on any keyboard layout, Hebrew
// included) with its modifiers. The UI matches them while it has the keyboard;
// the main process while a website does, and shows them in the View menu.

export type ShortcutId = "toggle-title-bar" | "toggle-address-bar" | "summarize-conversation";
export const SHORTCUT_IDS: readonly ShortcutId[] = ["toggle-title-bar", "toggle-address-bar", "summarize-conversation"];

/**
 * App AI's shortcuts and the feature each needs: they act on conversations (never caught in a website), and
 * aren't listed or heard while their feature can't run.
 */
export const AI_SHORTCUTS: Partial<Record<ShortcutId, string>> = { "summarize-conversation": "summaries" };

export interface Chord {
  /** The physical key (KeyboardEvent.code): "KeyB", "Digit1", "Backslash"… */
  code: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Each shortcut's chord, or null: none (you cleared it). */
export type Bindings = Record<ShortcutId, Chord | null>;

/** ⌘ on a Mac, Ctrl elsewhere. */
const mod = (mac: boolean, code: string, extra: Partial<Chord> = {}): Chord => ({ code, meta: mac, ctrl: !mac, alt: false, shift: false, ...extra });

/** ⇧⌘B: the title bar (like a browser's ⇧⌘B for its bookmarks bar). ⇧⌘L: the address bar (⌘L puts you in it). ⇧⌘S: App AI's summary. */
export function defaultBindings(mac: boolean): Bindings {
  return {
    "toggle-title-bar": mod(mac, "KeyB", { shift: true }),
    "toggle-address-bar": mod(mac, "KeyL", { shift: true }),
    // ⇧⌘S: summarize the conversation you're in (App AI).
    "summarize-conversation": mod(mac, "KeyS", { shift: true }),
  };
}

export function sameChord(a: Chord, b: Chord): boolean {
  return a.code === b.code && a.meta === b.meta && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift;
}

/** Which of your shortcuts `pressed` is, if any (among `ids`). */
export function shortcutFor(bindings: Bindings, pressed: Chord, ids: readonly ShortcutId[] = SHORTCUT_IDS): ShortcutId | null {
  return ids.find((id) => {
    const c = bindings[id];
    return c !== null && sameChord(c, pressed);
  }) ?? null;
}

/** Punctuation and arrows, by code: how they're written on a key, and in an Electron accelerator. */
const KEYS: Record<string, { label: string; accel: string }> = {
  Backslash: { label: "\\", accel: "\\" },
  BracketLeft: { label: "[", accel: "[" },
  BracketRight: { label: "]", accel: "]" },
  Comma: { label: ",", accel: "," },
  Period: { label: ".", accel: "." },
  Slash: { label: "/", accel: "/" },
  Semicolon: { label: ";", accel: ";" },
  Quote: { label: "'", accel: "'" },
  Backquote: { label: "`", accel: "`" },
  Minus: { label: "-", accel: "-" },
  Equal: { label: "=", accel: "=" },
  ArrowUp: { label: "↑", accel: "Up" },
  ArrowDown: { label: "↓", accel: "Down" },
  ArrowLeft: { label: "←", accel: "Left" },
  ArrowRight: { label: "→", accel: "Right" },
};

/** The key as written on it ("B", "7", "F5", "["), or null for a key a shortcut can't use (Space, Tab, a modifier…). */
export function keyName(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return KEYS[code]?.label ?? null;
}

/** How a chord reads: "⇧⌘B" on a Mac (Apple's order: ⌃⌥⇧⌘), "Ctrl+Shift+B" elsewhere. */
export function chordLabel(c: Chord, mac: boolean): string {
  const key = keyName(c.code) ?? c.code;
  if (mac) return `${c.ctrl ? "⌃" : ""}${c.alt ? "⌥" : ""}${c.shift ? "⇧" : ""}${c.meta ? "⌘" : ""}${key}`;
  return [c.ctrl && "Ctrl", c.alt && "Alt", c.shift && "Shift", c.meta && "Win", key].filter(Boolean).join("+");
}

/** The chord as an Electron menu accelerator ("Shift+Command+B"), or undefined if it has none. */
export function accelerator(c: Chord, mac: boolean): string | undefined {
  const name = keyName(c.code);
  if (!name) return undefined;
  const key = KEYS[c.code]?.accel ?? name;
  return [c.ctrl && "Control", c.alt && "Alt", c.shift && "Shift", c.meta && (mac ? "Command" : "Super"), key].filter(Boolean).join("+");
}

/** A shortcut needs ⌘ or Ctrl (⌥ or ⇧ alone would type a character) and a key it can use. */
export function usableChord(c: Chord): boolean {
  return (c.meta || c.ctrl) && keyName(c.code) !== null;
}

/** One of W4's own shortcuts or the system's. `own`: listed in Settings (as `label`, if it stands for several). */
export interface Reserved {
  chord: Chord;
  what: string;
  own: boolean;
  label?: string;
}

/** W4's own shortcuts (and the system's), which a changed one can't take. */
/** `app`: the brand's name, for "Quit W4" and "Hide W4". */
export function reservedChords(mac: boolean, app = "W4"): Reserved[] {
  const own = (code: string, what: string, extra: Partial<Chord> = {}) => ({ chord: mod(mac, code, extra), what, own: true });
  const system = (code: string, what: string, extra: Partial<Chord> = {}) => ({ chord: mod(mac, code, extra), what, own: false });
  return [
    own("KeyT", "Open a person, agent or website"),
    own("KeyK", "Search"),
    own("KeyN", "New conversation"),
    own("Digit1", "Chat only"),
    own("Digit2", "Split view"),
    own("Digit3", "App focus"),
    own("Comma", "Settings"),
    own("Backslash", "Dock or undock the sidebar"),
    own("KeyL", "Go to the address bar"),
    own("KeyD", "Pin or unpin a website"),
    own("KeyW", "Close a website"),
    own("KeyR", "Reload a website"),
    own("BracketLeft", "Back"),
    own("BracketRight", "Forward"),
    own("ArrowLeft", "Back"),
    own("ArrowRight", "Forward"),
    // ⌃1…⌃9, listed once.
    ...Array.from({ length: 9 }, (_, i) => ({
      chord: { code: `Digit${i + 1}`, meta: false, ctrl: true, alt: false, shift: false },
      what: "Switch profiles",
      own: i === 0,
      ...(i === 0 && { label: mac ? "⌃1 … ⌃9" : "Ctrl+1 … 9" }),
    })),
    system("KeyZ", "Undo"),
    system("KeyZ", "Redo", { shift: true }),
    system("KeyX", "Cut"),
    system("KeyC", "Copy"),
    system("KeyV", "Paste"),
    system("KeyA", "Select all"),
    system("KeyQ", `Quit ${app}`),
    system("KeyH", `Hide ${app}`),
    system("KeyM", "Minimize"),
    system("KeyW", "Close the window", { shift: true }),
    system("KeyF", "Full screen", { ctrl: true }),
    system("Digit0", "Actual size"),
    system("Equal", "Zoom in"),
    system("Minus", "Zoom out"),
  ];
}

/** Why `c` can't be one of your shortcuts (taken by W4, the system or another one of yours), or null if it can. */
export function chordConflict(
  c: Chord,
  mac: boolean,
  bindings: Bindings,
  self: ShortcutId,
  names: Record<ShortcutId, string>,
  app = "W4",
): string | null {
  const taken = reservedChords(mac, app).find((r) => sameChord(r.chord, c));
  if (taken) return `${chordLabel(c, mac)} already does “${taken.what}”.`;
  const other = SHORTCUT_IDS.find((id) => id !== self && bindings[id] !== null && sameChord(bindings[id] as Chord, c));
  return other ? `${chordLabel(c, mac)} already does “${names[other]}”.` : null;
}

/** Bindings from storage (or the main process): what's valid in them, the defaults for the rest. */
export function parseBindings(raw: unknown, mac: boolean): Bindings {
  const out = defaultBindings(mac);
  if (!raw || typeof raw !== "object") return out;
  for (const id of SHORTCUT_IDS) {
    const v = (raw as Record<string, unknown>)[id];
    if (v === null) out[id] = null;
    else if (isChord(v) && usableChord(v)) out[id] = { code: v.code, meta: v.meta, ctrl: v.ctrl, alt: v.alt, shift: v.shift };
  }
  return out;
}

function isChord(v: unknown): v is Chord {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return typeof c.code === "string" && c.code.length <= 32 && ["meta", "ctrl", "alt", "shift"].every((k) => typeof c[k] === "boolean");
}
