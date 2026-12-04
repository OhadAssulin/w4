import { ArrowUp } from "lucide-react";
import { useLayoutEffect } from "react";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";
import { ComposerField } from "../ComposerField";
import { useComposerState } from "../useComposerState";

/** Replying in a thread: text and mentions (files stay in the conversation for now). */
export function ThreadComposer({ room, root, latest }: { room: RoomSummary; root: string; latest: string }) {
  const s = useComposerState(room, { root, latest });
  useLayoutEffect(() => {
    const el = s.inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(180, Math.max(44, el.scrollHeight))}px`;
  }, [s.text, s.inputRef]);
  const canSend = s.text.trim().length > 0;
  return (
    <div className="shrink-0 border-t border-line-soft px-3 pt-2.5 pb-3">
      <ComposerField
        room={room}
        s={s}
        inline
        onFiles={() => useUi.getState().toast("Send files in the conversation; threads take text for now.")}
        onSubmit={() => void s.send()}
        placeholder="Reply in thread…"
        className="relative rounded-[14px] border border-line bg-surface transition-shadow focus-within:border-accent/45 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--w4-accent)_10%,transparent)]"
        textareaClass="py-2.5 pl-3.5"
      >
        <button
          type="button"
          aria-label="Send reply"
          disabled={!canSend}
          onClick={() => void s.send()}
          className={`m-[5px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${canSend ? "bg-accent text-surface hover:bg-accent-strong" : "text-muted"}`}
        >
          <ArrowUp size={17} strokeWidth={1.9} />
        </button>
      </ComposerField>
    </div>
  );
}
