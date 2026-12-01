import type { Suggestion } from "@w4/events";
import { ArrowUp, AtSign, Paperclip, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { sendAttachment, sendText } from "@/core/matrix/messages";
import { latestSuggestions } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useUi } from "@/stores/ui";
import { MentionMenu } from "./MentionMenu";
import { SuggestionChips } from "./SuggestionChips";
import { TypingLine } from "./TypingLine";
import { useComposerState } from "./useComposerState";

function placeholder(room: RoomSummary): string {
  if (room.kind === "dm" || room.kind === "agent") return `Message ${room.name}…`;
  return "Message everyone…";
}

function useUploads(roomId: string) {
  const [uploading, setUploading] = useState(0);
  const upload = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      setUploading((n) => n + 1);
      try {
        await sendAttachment(roomId, file);
      } catch {
        useUi.getState().toast(`Couldn't send ${file.name}`, "error");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  return { uploading, upload };
}

export function Composer({ room, timeline, narrow = true }: { room: RoomSummary; timeline: RoomTimeline; narrow?: boolean }) {
  const s = useComposerState(room);
  const fileRef = useRef<HTMLInputElement>(null);
  const { uploading, upload } = useUploads(room.roomId);
  const suggestions = latestSuggestions(timeline.items);

  useLayoutEffect(() => {
    const el = s.inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(220, Math.max(48, el.scrollHeight))}px`;
  }, [s.text, s.inputRef]);

  const pickSuggestion = (sug: Suggestion) => {
    const mention = sug.mention ? room.members.find((m) => m.userId === sug.mention) : undefined;
    const prompt = sug.prompt ?? sug.label;
    const text = mention && !prompt.includes(`@${mention.name}`) ? `@${mention.name} ${prompt}` : prompt;
    void sendText(room.roomId, text, mention ? [{ userId: mention.userId, name: mention.name, isAgent: mention.isAgent }] : []);
  };

  const canSend = s.text.trim().length > 0;
  return (
    <div className="shrink-0 border-t border-[#eae5ed] px-[22px] pt-3 pb-2.5">
      <div className={narrow ? "" : "mx-auto max-w-[760px] px-2.5"}>
      {suggestions && !s.text && <SuggestionChips suggestions={suggestions.suggestions} onPick={pickSuggestion} />}
      <div
        className="relative rounded-[10px] border border-[#e0d5e9] bg-surface transition-shadow focus-within:border-lavender-card-line focus-within:shadow-[0_0_0_3px_rgba(113,83,154,0.08)]"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
        }}
      >
        <MentionMenu candidates={s.matches} index={s.index} onPick={s.pick} onHover={s.setIndex} />
        {(s.reply || s.editing) && (
          <div className="flex items-center gap-2 border-b border-line-soft px-3.5 py-2 text-[13px] text-muted">
            <span className="min-w-0 flex-1 truncate">
              {s.editing ? "Editing your message" : <>Replying to <span className="font-medium text-ink-2">{s.reply?.senderName}</span>: {s.reply?.body}</>}
            </span>
            <button type="button" aria-label="Cancel" onClick={() => s.bus.clear()} className="rounded p-0.5 hover:bg-black/5">
              <X size={14} />
            </button>
          </div>
        )}
        <textarea
          ref={s.inputRef}
          value={s.text}
          rows={1}
          aria-label={placeholder(room)}
          placeholder={placeholder(room)}
          onChange={(e) => s.change(e.target.value, e.target.selectionStart)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              void upload(files);
            }
          }}
          onKeyDown={(e) => {
            if (s.mentionKey(e)) return;
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void s.send();
            }
            if (e.key === "Escape" && (s.reply || s.editing)) s.bus.clear();
          }}
          className="scroll-thin block w-full resize-none bg-transparent px-[14px] pt-[13px] text-[16px] leading-[24px] text-ink outline-none placeholder:text-muted"
        />
        <div className="flex items-center gap-1 px-[18px] pt-1 pb-2">
          <button type="button" aria-label="Attach a file" title="Attach" onClick={() => fileRef.current?.click()} className="flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-black/[0.04] hover:text-ink">
            <Paperclip size={18} strokeWidth={1.6} />
          </button>
          <button type="button" aria-label="Mention someone" title="Mention" onClick={s.startMention} className="ml-1.5 flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-black/[0.04] hover:text-ink">
            <AtSign size={18} strokeWidth={1.6} />
          </button>
          {uploading > 0 && <span className="ml-2 text-[12px] text-faint">Encrypting and uploading…</span>}
          <span className="flex-1" />
          <button
            type="button"
            aria-label="Send"
            disabled={!canSend}
            onClick={() => void s.send()}
            className={`flex h-[34px] w-[34px] items-center justify-center rounded-[8px] text-white transition-colors ${canSend ? "bg-accent hover:bg-accent-strong" : "bg-send"}`}
          >
            <ArrowUp size={17} strokeWidth={2} />
          </button>
        </div>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => e.target.files && void upload(e.target.files)} />
      </div>
      <TypingLine names={room.typingNames} />
      </div>
    </div>
  );
}
