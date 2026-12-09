// Composer logic: drafts, mention autocomplete, typing notifications, sending.
import { isPhone } from "@/hooks/usePhone";
import { useCallback, useEffect, useRef, useState } from "react";
import { activeMention, insertMention, type MentionQuery } from "@/core/mentions";
import { isAbility, type AtCandidate } from "@/core/at-menu";
import { remember, useAtMatches } from "./useAtMenu";
import { editText, sendText, setTyping } from "@/core/matrix/messages";
import type { AiGenerated } from "@w4/events";
import type { RoomSummary } from "@/core/types";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { composerScope, useComposerBus } from "./composer-bus";
import { editLastMessage } from "./message-menu";
import { useComposerHistory } from "./useComposerHistory";

/** `thread`: compose in a thread (its root and latest message) instead of the conversation. */
export function useComposerState(room: RoomSummary, thread?: { root: string; latest: string }) {
  // Drafts, replies and edits are per composer: the conversation's, or this thread's.
  const roomId = composerScope(room.roomId, thread?.root);
  const draft = useTimeline((s) => s.drafts[roomId] ?? "");
  const setDraft = useTimeline((s) => s.setDraft);
  const [text, setText] = useState(draft);
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [index, setIndex] = useState(0);
  const picked = useRef<AtCandidate[]>([]);
  // After picking an ability: what to write next, as ghost text until you type.
  const [hint, setHint] = useState<string | null>(null);
  // An App AI result put here (Send to chat): sent with its marker, unless the field is emptied first.
  const generated = useRef<AiGenerated | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bus = useComposerBus();
  const editing = bus.editing?.roomId === roomId ? bus.editing.item : null;
  const reply = bus.reply?.roomId === roomId ? bus.reply.item : null;
  const history = useComposerHistory(room.roomId, roomId, { text, picked, generated, setText, setQuery, setHint, setDraft: (t: string) => setDraft(roomId, t) });

  useEffect(() => {
    setText(useTimeline.getState().drafts[roomId] ?? "");
    picked.current = [];
    generated.current = null;
    setQuery(null);
    setHint(null);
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
      if (bus.insert.generated) generated.current = bus.insert.generated;
      if (bus.insert.picks) picked.current.push(...bus.insert.picks);
      setText((t) => (t ? `${t} ${bus.insert?.text}` : (bus.insert?.text ?? "")));
      inputRef.current?.focus();
    }
  }, [bus.insert, roomId]);

  const { groups, matches, appLine } = useAtMatches(room, text, query, picked.current);

  const change = useCallback(
    (value: string, caret: number) => {
      setText(value);
      setHint(null);
      history.typed();
      if (!value.trim()) generated.current = null;
      if (!editing) setDraft(roomId, value);
      setQuery(activeMention(value, caret));
      setIndex(0);
      setTyping(room.roomId, value.length > 0);
    },
    [editing, roomId, room.roomId, setDraft],
  );

  const pick = usePick({ query, text, room, roomId, picked, inputRef, setText, setQuery, setHint, setDraft });

  /** Empties the field after sending: text, draft, typing, picked mentions, reply/edit banner. */
  const clearField = useCallback(() => {
    setText("");
    setDraft(roomId, "");
    setTyping(room.roomId, false);
    picked.current = [];
    generated.current = null;
    setHint(null);
    bus.clear();
  }, [bus, roomId, room.roomId, setDraft]);

  const send = useCallback(async () => {
    const value = text.trim();
    if (!value) return;
    const mentions = picked.current;
    const marker = generated.current;
    clearField();
    if (!editing) history.sent({ text: value, mentions });
    if (editing && value === editing.body.trim()) return;
    try {
      if (editing) await editText(room.roomId, editing.id, value, mentions);
      else await sendText(room.roomId, value, mentions, reply?.id, thread, marker);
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

  const mentionKey = (e: React.KeyboardEvent) => mentionMenuKey(e, { open: Boolean(query), matches, index, setIndex, pick, close: () => setQuery(null) });

  const startMention = () => insertAt(inputRef.current, text, change);

  // editLast: ⌘↑ (Ctrl+↑) in an empty field edits your last message here (this conversation, or this thread).
  return { text, change, send, takeCaption, inputRef, matches, groups, index, setIndex, pick, mentionKey, historyKey: (e: React.KeyboardEvent<HTMLTextAreaElement>) => !editing && history.key(e), hint, appLine, editLast: () => !text && !editing && editLastMessage(room.roomId, thread?.root), startMention, editing, reply, bus };
}

/** A key in the mention menu (↑ ↓ pick, Enter / Tab choose, Escape close). True when the menu handled it. */
function mentionMenuKey(
  e: React.KeyboardEvent,
  m: { open: boolean; matches: AtCandidate[]; index: number; setIndex: (f: (i: number) => number) => void; pick: (c: AtCandidate) => void; close: () => void },
): boolean {
  if (!m.open || m.matches.length === 0) return false;
  const n = m.matches.length;
  if (e.key === "ArrowDown") m.setIndex((i) => (i + 1) % n);
  else if (e.key === "ArrowUp") m.setIndex((i) => (i - 1 + n) % n);
  else if (e.key === "Enter" || e.key === "Tab") {
    const c = m.matches[m.index];
    if (c) m.pick(c);
  } else if (e.key === "Escape") m.close();
  else return false;
  e.preventDefault();
  return true;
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

interface PickDeps {
  query: MentionQuery | null;
  text: string;
  room: RoomSummary;
  roomId: string;
  picked: { current: AtCandidate[] };
  inputRef: { current: HTMLTextAreaElement | null };
  setText: (t: string) => void;
  setQuery: (q: MentionQuery | null) => void;
  setHint: (h: string | null) => void;
  setDraft: (roomId: string, text: string) => void;
}

/** Picking a row of the @ menu: it goes in the message (a paid ability you haven't accepted opens its popup instead). */
function usePick({ query, text, room, roomId, picked, inputRef, setText, setQuery, setHint, setDraft }: PickDeps) {
  return useCallback(
    (c: AtCandidate) => {
      if (!query) return;
      // The "@…" you typed stays; the popup is where you can turn it on.
      if (isAbility(c) && c.needsPurchase && c.agentId) {
        setQuery(null);
        useUi.getState().set({ modal: { type: "abilities", agentId: c.agentId, focus: c.name } });
        return;
      }
      const next = insertMention(text, query, c);
      remember(picked, c, room);
      setText(next.text);
      setDraft(roomId, next.text);
      setQuery(null);
      setHint(isAbility(c) && c.hint ? c.hint : null);
      requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.caret, next.caret));
    },
    [query, room, roomId, setDraft, text, picked, inputRef, setText, setQuery, setHint],
  );
}
