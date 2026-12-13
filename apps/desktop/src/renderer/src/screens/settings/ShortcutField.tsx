// One of your shortcuts in Settings: click it, press the new one (Esc cancels,
// ⌫ leaves it without one), or put W4's back. One W4 or the system already
// uses (⌘T, ⌘C…) isn't taken; it says what has it.
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { IconButton } from "@/components/common/Button";
import { chordOf, mac, SHORTCUT_NAMES, useShortcutKeys } from "@/core/shortcuts";
import { chordConflict, chordLabel, defaultBindings, keyName, sameChord, usableChord, type ShortcutId } from "../../../../shared/shortcuts";
import { brandName } from "@/core/brand";

const MODIFIERS = new Set(["Meta", "Control", "Alt", "Shift", "CapsLock", "Fn"]);
const bare = (e: KeyboardEvent) => !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;

/** Listens for the new shortcut while `on`: `done` once it's set, cleared or cancelled; `fail` says why a chord can't be one. */
function useRecorder(id: ShortcutId, on: boolean, done: () => void, fail: (why: string) => void): void {
  useEffect(() => {
    if (!on) return;
    const keys = useShortcutKeys.getState();
    keys.setRecording(true);
    const onKey = (e: KeyboardEvent) => {
      // Nothing else hears it meanwhile (W4's shortcuts, Esc closing things).
      e.preventDefault();
      e.stopImmediatePropagation();
      if (MODIFIERS.has(e.key)) return;
      if (e.key === "Escape" && bare(e)) return done();
      if ((e.key === "Backspace" || e.key === "Delete") && bare(e)) {
        keys.bind(id, null);
        return done();
      }
      const chord = chordOf(e);
      if (!usableChord(chord)) return fail(keyName(chord.code) ? `Hold ${mac ? "⌘ or ⌃" : "Ctrl"} with it.` : "That key can't be a shortcut.");
      const taken = chordConflict(chord, mac, useShortcutKeys.getState().bindings, id, SHORTCUT_NAMES, brandName());
      if (taken) return fail(taken);
      keys.bind(id, chord);
      done();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", done);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", done);
      useShortcutKeys.getState().setRecording(false);
    };
  }, [id, on, done, fail]);
}

export function ShortcutField({ id }: { id: ShortcutId }) {
  const chord = useShortcutKeys((s) => s.bindings[id]);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stable, so the recorder isn't re-attached on every render. Done (set, cleared, cancelled): an earlier "already does…" goes.
  const done = useCallback(() => (setRecording(false), setError(null)), []);
  const fail = useCallback((why: string) => setError(why), []);
  useRecorder(id, recording, done, fail);
  const base = defaultBindings(mac)[id];
  const isDefault = chord && base ? sameChord(chord, base) : chord === base;
  const name = SHORTCUT_NAMES[id];
  const shown = chord ? chordLabel(chord, mac) : "None";
  return (
    <div className="flex shrink-0 flex-col items-end gap-1 max-[700px]:items-stretch">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={recording ? `${name}: press the new shortcut` : `${name}: ${shown}. Change it`}
          aria-pressed={recording}
          onClick={() => {
            setError(null);
            setRecording((r) => !r);
          }}
          className={`flex h-9 min-w-[112px] items-center justify-center rounded-[8px] border px-3 text-[13.5px] transition-colors ${
            recording ? "border-accent bg-lavender-card text-accent shadow-[var(--w4-focus)]" : "border-line bg-surface text-ink hover:border-lavender-card-line"
          }`}
        >
          {recording ? "Press keys…" : chord ? <kbd className="font-sans font-medium tracking-[0.04em]">{shown}</kbd> : <span className="text-muted">None</span>}
        </button>
        {!isDefault && base && (
          <IconButton label={`Back to ${chordLabel(base, mac)}`} onClick={() => (useShortcutKeys.getState().reset(id), setError(null), setRecording(false))}>
            <RotateCcw size={15} />
          </IconButton>
        )}
      </div>
      {error ? (
        <p role="alert" className="max-w-[260px] text-right text-[12px] leading-[16px] text-danger max-[700px]:text-left">
          {error}
        </p>
      ) : (
        recording && <p className="text-[12px] leading-[16px] text-muted">Esc cancels · ⌫ for none</p>
      )}
    </div>
  );
}
