import type { Suggestion } from "@w4/events";
import { ArrowUp, AtSign, Paperclip } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sendAttachment, sendText } from "@/core/matrix/messages";
import { useTheme } from "@/core/theme";
import { latestSuggestions } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useUi } from "@/stores/ui";
import { useComposerBus } from "./composer-bus";
import { ComposerField } from "./ComposerField";
import { SuggestionChips } from "./SuggestionChips";
import { TypingLine } from "./TypingLine";
import { useComposerState } from "./useComposerState";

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

/** ⌘K "Attach a file" reaches the hidden file input through the composer bus. */
function useAttachRequests(roomId: string, fileRef: React.RefObject<HTMLInputElement | null>) {
  const attach = useComposerBus((b) => b.attach);
  useEffect(() => {
    if (attach?.roomId === roomId) fileRef.current?.click();
  }, [attach, roomId, fileRef]);
}

export function Composer({ room, timeline, narrow = true }: { room: RoomSummary; timeline: RoomTimeline; narrow?: boolean }) {
  const s = useComposerState(room);
  const { modern } = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const { uploading, upload } = useUploads(room.roomId);
  const suggestions = latestSuggestions(timeline.items);
  useAttachRequests(room.roomId, fileRef);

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
  const fileInput = <input ref={fileRef} type="file" multiple hidden onChange={(e) => e.target.files && void upload(e.target.files)} />;
  const uploadingNote = uploading > 0 && <span className="text-[12px] text-faint">Encrypting and uploading…</span>;
  const width = narrow ? "" : `mx-auto ${modern ? "max-w-[1040px] px-2" : "max-w-[760px] px-2.5"}`;

  if (modern) {
    return (
      <div className="shrink-0 px-5 pt-2 pb-4 max-[700px]:px-3 max-[700px]:pb-2">
        <div className={width}>
          <ComposerField
            room={room}
            s={s}
            upload={upload}
            inline
            className="relative rounded-[14px] border border-line bg-surface transition-shadow focus-within:border-accent/45 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--w4-accent)_10%,transparent)]"
            textareaClass="py-3 pl-[18px]"
          >
            <button
              type="button"
              aria-label="Send"
              disabled={!canSend}
              onClick={() => void s.send()}
              className={`m-[6px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                canSend ? "bg-accent text-surface hover:bg-accent-strong" : "text-muted"
              }`}
            >
              <ArrowUp size={19} strokeWidth={1.9} />
            </button>
            {fileInput}
          </ComposerField>
          {uploadingNote && <p className="mt-1.5 pl-2">{uploadingNote}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-line-soft px-[22px] pt-3 pb-2.5">
      <div className={width}>
        {suggestions && !s.text && <SuggestionChips suggestions={suggestions.suggestions} onPick={pickSuggestion} />}
        <ComposerField
          room={room}
          s={s}
          upload={upload}
          className="relative rounded-[10px] border border-lavender-line bg-surface transition-shadow focus-within:border-lavender-card-line focus-within:shadow-[0_0_0_3px_rgba(113,83,154,0.08)]"
          textareaClass="px-[14px] pt-[13px]"
        >
          <div className="flex items-center gap-1 px-[18px] pt-1 pb-2">
            <button type="button" aria-label="Attach a file" title="Attach" onClick={() => fileRef.current?.click()} className="flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink">
              <Paperclip size={18} strokeWidth={1.6} />
            </button>
            <button type="button" aria-label="Mention someone" title="Mention" onClick={s.startMention} className="ml-1.5 flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink">
              <AtSign size={18} strokeWidth={1.6} />
            </button>
            {uploadingNote && <span className="ml-2">{uploadingNote}</span>}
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
          {fileInput}
        </ComposerField>
        <TypingLine />
      </div>
    </div>
  );
}
