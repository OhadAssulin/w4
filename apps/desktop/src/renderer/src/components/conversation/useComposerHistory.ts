// ↑ / ↓ in the composer: your earlier messages in this conversation, like a
// shell's history. ↓ past the newest gives back what you were typing.
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { AtCandidate } from "@/core/at-menu";
import { atHistoryEdge, rememberSent, sentIn, stepHistory, type SentEntry } from "@/core/composer-history";

/** The composer's field, as the history reads and fills it. */
export interface HistoryField {
  text: string;
  picked: RefObject<AtCandidate[]>;
  generated: RefObject<unknown>;
  setText: (text: string) => void;
  setDraft: (text: string) => void;
  setQuery: (q: null) => void;
  setHint: (h: null) => void;
}

/** `roomId`: whose history; `scope`: the composer (the conversation's, or a thread's). */
export function useComposerHistory(roomId: string, scope: string, field: HistoryField) {
  // Which message is showing (null: what you were typing, kept in `stash`).
  const browsing = useRef<{ index: number | null; stash: SentEntry }>({ index: null, stash: { text: "" } });

  useEffect(() => {
    browsing.current = { index: null, stash: { text: "" } };
  }, [scope]);

  /** Typing: the field is yours again (an entry you changed is now your draft). */
  const typed = useCallback(() => {
    browsing.current.index = null;
  }, []);

  /** A message went out: it's the newest in the history. */
  const sent = useCallback(
    (entry: SentEntry) => {
      browsing.current = { index: null, stash: { text: "" } };
      rememberSent(roomId, entry);
    },
    [roomId],
  );

  function show(entry: SentEntry) {
    field.setText(entry.text);
    field.setDraft(entry.text);
    field.picked.current = entry.mentions?.slice() ?? [];
    field.generated.current = null;
    field.setQuery(null);
    field.setHint(null);
  }

  /** ↑ / ↓ on the field's first / last line, with no modifier. True when the history took the key. */
  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const dir = e.key === "ArrowUp" ? "up" : e.key === "ArrowDown" ? "down" : null;
    if (!dir || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
    const el = e.currentTarget;
    if (!atHistoryEdge(el.value, el.selectionStart, el.selectionEnd, dir)) return false;
    const list = sentIn(roomId);
    const b = browsing.current;
    const next = stepHistory(list.length, b.index, dir);
    if (next === undefined) return false;
    if (b.index === null) b.stash = { text: field.text, mentions: field.picked.current.slice() };
    b.index = next;
    const entry = next === null ? b.stash : list[next]!;
    show(entry);
    requestAnimationFrame(() => el.setSelectionRange(entry.text.length, entry.text.length));
    return true;
  };

  return { typed, sent, key };
}
