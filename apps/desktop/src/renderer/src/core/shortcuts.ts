// Your shortcuts (Settings → Shortcuts): show or hide the title bar (a
// conversation's, for all conversations; a website's, for all websites) and
// websites' address bar. Kept on this device. The main process gets them too: it
// catches them while a website has the keyboard, and shows them in the View menu.
import { useEffect } from "react";
import { create } from "zustand";
import type { UiCommand } from "../../../shared/ipc";
import { AI_SHORTCUTS, chordLabel, defaultBindings, parseBindings, sameChord, SHORTCUT_IDS, shortcutFor, type Bindings, type Chord, type ShortcutId } from "../../../shared/shortcuts";
import type { AiFeature } from "@w4/ai";
import { summarizeConversation } from "./ai/conversation";
import { useAi } from "./ai/store";
import { useUi, type SidebarMode } from "@/stores/ui";
import { bridge, config } from "./config";
import { exitFullScreen } from "./fullscreen";

const KEY = "w4.shortcuts";
export const mac = config.platform === "darwin";

export const SHORTCUT_NAMES: Record<ShortcutId, string> = {
  "toggle-title-bar": "Show or hide the title bar",
  "toggle-address-bar": "Show or hide the address bar",
  "summarize-conversation": "Summarize the conversation",
};

function load(): Bindings {
  try {
    return parseBindings(JSON.parse(localStorage.getItem(KEY) ?? "null"), mac);
  } catch {
    return defaultBindings(mac);
  }
}

/** Only what you changed is kept, so the rest follows W4's defaults. */
function save(bindings: Bindings): void {
  const defaults = defaultBindings(mac);
  const changed = Object.fromEntries(
    SHORTCUT_IDS.filter((id) => {
      const [now, base] = [bindings[id], defaults[id]];
      return !(now && base ? sameChord(now, base) : now === base);
    }).map((id) => [id, bindings[id]]),
  );
  try {
    localStorage.setItem(KEY, JSON.stringify(changed));
  } catch {
    // Storage unavailable: kept for this session only.
  }
  useShortcutKeys.setState({ bindings });
}

interface ShortcutKeysState {
  bindings: Bindings;
  /** Settings is waiting for you to press a new one: shortcuts don't act meanwhile. */
  recording: boolean;
  /** `chord` null: none. */
  bind: (id: ShortcutId, chord: Chord | null) => void;
  reset: (id: ShortcutId) => void;
  setRecording: (on: boolean) => void;
}

export const useShortcutKeys = create<ShortcutKeysState>((set, get) => ({
  bindings: load(),
  recording: false,
  bind: (id, chord) => save({ ...get().bindings, [id]: chord }),
  reset: (id) => save({ ...get().bindings, [id]: defaultBindings(mac)[id] }),
  setRecording: (recording) => set({ recording }),
}));

/** App AI's shortcuts exist only while their feature can run (others always). */
export function aiShortcutOn(id: ShortcutId): boolean {
  const feature = AI_SHORTCUTS[id];
  return !feature || useAi.getState().can(feature as AiFeature);
}

/** How a shortcut reads in a menu ("⇧⌘B"), or undefined if it has none. */
export function shortcutHint(id: ShortcutId): string | undefined {
  const chord = useShortcutKeys.getState().bindings[id];
  return chord ? chordLabel(chord, mac) : undefined;
}

export const chordOf = (e: KeyboardEvent): Chord => ({ code: e.code, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });

const flip = (mode: SidebarMode): SidebarMode => (mode === "docked" ? "undocked" : "docked");

/** Does what a shortcut (or the main process) says. */
export function runCommand(command: UiCommand): void {
  const ui = useUi.getState();
  if (command === "summarize-conversation") {
    if (ui.view.type === "room") summarizeConversation(ui.view.roomId);
    return;
  }
  if (command === "exit-full-screen") exitFullScreen();
  else if (command === "toggle-address-bar") ui.setAddressBar(!ui.addressBar);
  // The title bar of what you're looking at: every conversation's, or every website's.
  else if (ui.perspective || ui.view.type === "room") ui.setTitleBar(flip(ui.titleBar));
  else if (ui.view.type === "oldweb") ui.setSiteTitleBar(flip(ui.siteTitleBar));
}

/** Shell: your shortcuts while the UI has the keyboard, and what the main process asks for. */
export function useShortcutKeysEffect(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useShortcutKeys.getState();
      if (s.recording) return;
      const id = shortcutFor(s.bindings, chordOf(e));
      // App AI's keys aren't W4's while their feature can't run: the key does what it would without them.
      if (!id || !aiShortcutOn(id)) return;
      // Before W4's other keys (capture): ⌃⌘L stays yours, not also ⌘L's.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) runCommand(id);
    };
    window.addEventListener("keydown", onKey, true);
    const off = bridge.shortcuts?.onCommand(runCommand);
    // The main process hears them now, and whenever you change them (no re-render of the Shell).
    bridge.shortcuts?.set(useShortcutKeys.getState().bindings);
    const unsub = useShortcutKeys.subscribe((s, prev) => s.bindings !== prev.bindings && bridge.shortcuts?.set(s.bindings));
    return () => {
      window.removeEventListener("keydown", onKey, true);
      off?.();
      unsub();
    };
  }, []);
}
