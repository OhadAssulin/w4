// Lets timeline actions (reply / edit) reach the composer without prop drilling.
import { create } from "zustand";
import type { AiGenerated } from "@w4/events";
import type { AtCandidate } from "@/core/at-menu";
import type { MessageItem } from "@/core/types";

interface ComposerBus {
  reply: { roomId: string; item: MessageItem } | null;
  editing: { roomId: string; item: MessageItem } | null;
  /** Text to insert (e.g. a suggestion chip); consumed by the composer. `generated`: an App AI result (Send to chat). */
  insert: { roomId: string; text: string; nonce: number; generated?: AiGenerated; picks?: AtCandidate[] } | null;
  replyTo: (roomId: string, item: MessageItem) => void;
  edit: (roomId: string, item: MessageItem) => void;
  clear: () => void;
  /** `picks`: what the text refers to, as if picked from the @ menu (an ability's pill, used again). */
  put: (roomId: string, text: string, generated?: AiGenerated, picks?: AtCandidate[]) => void;
  /** Asks the composer to open its file picker (⌘K "Attach a file" in the quiet composer). */
  attach: { roomId: string; nonce: number } | null;
  requestAttach: (roomId: string) => void;
}

/** Which composer an action is for: the conversation's, or a thread's (its own drafts, replies, edits). */
export const composerScope = (roomId: string, threadRoot?: string | null) => (threadRoot ? `${roomId}#thread:${threadRoot}` : roomId);

export const useComposerBus = create<ComposerBus>((set) => ({
  reply: null,
  editing: null,
  insert: null,
  replyTo: (roomId, item) => set({ reply: { roomId, item }, editing: null }),
  edit: (roomId, item) => set({ editing: { roomId, item }, reply: null }),
  clear: () => set({ reply: null, editing: null }),
  put: (roomId, text, generated, picks) => set({ insert: { roomId, text, nonce: Date.now(), ...(generated && { generated }), ...(picks?.length && { picks }) } }),
  attach: null,
  requestAttach: (roomId) => set({ attach: { roomId, nonce: Date.now() } }),
}));
