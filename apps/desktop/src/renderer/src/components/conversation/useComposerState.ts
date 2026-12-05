// Composer logic: drafts, mention autocomplete, typing notifications, sending.
import { isPhone } from "@/hooks/usePhone";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { activeMention, filterCandidates, insertMention, type MentionCandidate, type MentionQuery } from "@/core/mentions";
import { editText, sendText, setTyping } from "@/core/matrix/messages";
import type { RoomSummary } from "@/core/types";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { composerScope, useComposerBus } from "./composer-bus";
import { editLastMessage } from "./message-menu";

/** `thread`: compose in a thread (its root and latest message) instead of the conversation. */
export function useComposerState(room: RoomSummary, thread?: { root: string; latest: string }) {
  // Drafts, replies and edits are per composer: the conversation's, or this thread's.
  const roomId = composerScope(room.roomId, thread?.root);
  const draft = useTimeline((s) => s.drafts[roomId] ?? "");
  const setDraft = useTimeline((s) => s.setDraft);
  const [text, setText] = useState(draft);
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [index, setIndex] = useState(0);
  const picked = useRef<MentionCandidate[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bus = useComposerBus();
  const editing = bus.editing?.roomId === roomId ? bus.editing.item : null;
  const reply = bus.reply?.roomId === roomId ? bus.reply.item : null;

  useEffect(() => {
    setText(useTimeline.getState().drafts[roomId] ?? "");
    picked.current = [];
    setQuery(null);
    // On a phone, opening a chat shouldn't throw up the keyboard.
    if (!isPhone()) inputRef.current?.focus();
  }, [roomId]);

  useEffect(() => {
    if (editing) {
      setText(editing.body);
      inputRef.current?.focus();
    }
  }, [editing]);

  // The draft changed elsewhere (typed on your other device, handed off): show it here too.
  useEffect(() => {
    if (!editing) setText((t) => (t === draft ? t : draft));
  }, [draft, editing]);

  useEffect(() => {
    if (bus.insert?.roomId === roomId) {
      setText((t) => (t ? `${t} ${bus.insert?.text}` : (bus.insert?.text ?? "")));
      inputRef.current?.focus();
    }
  }, [bus.insert, roomId]);

  const candidates = useMemo<MentionCandidate[]>(
    () => room.members.filter((m) => m.membership === "join" || m.membership === "invite").map((m) => ({ userId: m.userId, name: m.realName ?? m.name, ...(m.realName ? { label: m.name } : {}), isAgent: m.isAgent })),
    [room.members],
  );
  const matches = useMemo(() => (query ? filterCandidates(candidates, query.query) : []), [candidates, query]);

  const change = useCallback(
    (value: string, caret: number) => {
      setText(value);
      if (!editing) setDraft(roomId, value);
      setQuery(activeMention(value, caret));
      setIndex(0);
      setTyping(room.roomId, value.length > 0);
    },
    [editing, roomId, room.roomId, setDraft],
  );

  const pick = useCallback(
    (c: MentionCandidate) => {
      if (!query) return;
      const next = insertMention(text, query, c);
      picked.current.push(c);
      setText(next.text);
      setDraft(roomId, next.text);
      setQuery(null);
      requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.caret, next.caret));
    },
    [query, roomId, setDraft, text],
  );

  /** Empties the field after sending: text, draft, typing, picked mentions, reply/edit banner. */
  const clearField = useCallback(() => {
    setText("");
    setDraft(roomId, "");
    setTyping(room.roomId, false);
    picked.current = [];
    bus.clear();
  }, [bus, roomId, room.roomId, setDraft]);

  const send = useCallback(async () => {
    const value = text.trim();
    if (!value) return;
    const mentions = picked.current;
    clearField();
    if (editing && value === editing.body.trim()) return;
    try {
      if (editing) await editText(room.roomId, editing.id, value);
      else await sendText(room.roomId, value, mentions, reply?.id, thread);
    } catch {
      useUi.getState().toast("Message not sent. Check your connection.", "error");
    }
  }, [clearField, editing, reply, room.roomId, text, thread]);

  /** Takes what's typed as a caption for files being sent, clearing the field and the reply banner. */
  const takeCaption = useCallback((): { caption: string; replyTo?: string } => {
    const taken = { caption: text.trim(), replyTo: reply?.id };
    clearField();
    return taken;
  }, [clearField, reply, text]);

  /** Returns true when the key was handled by the mention menu. */
  const mentionKey = (e: React.KeyboardEvent): boolean => {
    if (!query || matches.length === 0) return false;
    if (e.key === "ArrowDown") setIndex((i) => (i + 1) % matches.length);
    else if (e.key === "ArrowUp") setIndex((i) => (i - 1 + matches.length) % matches.length);
    else if (e.key === "Enter" || e.key === "Tab") {
      const c = matches[index];
      if (c) pick(c);
    } else if (e.key === "Escape") setQuery(null);
    else return false;
    e.preventDefault();
    return true;
  };

  const startMention = () => insertAt(inputRef.current, text, change);

  // editLast: ↑ in an empty field edits your last message here (this conversation, or this thread).
  return { text, change, send, takeCaption, inputRef, matches, index, setIndex, pick, mentionKey, editLast: () => !text && !editing && editLastMessage(room.roomId, thread?.root), startMention, editing, reply, bus };
}

/** The "@" button: puts an @ at the caret (with a space before it if needed) and opens the menu. */
function insertAt(el: HTMLTextAreaElement | null, text: string, change: (value: string, caret: number) => void): void {
  const caret = el?.selectionStart ?? text.length;
  const before = text.slice(0, caret);
  const prefix = before && !/\s$/.test(before) ? " @" : "@";
  change(before + prefix + text.slice(caret), caret + prefix.length);
  requestAnimationFrame(() => {
    el?.focus();
    el?.setSelectionRange(caret + prefix.length, caret + prefix.length);
  });
}
