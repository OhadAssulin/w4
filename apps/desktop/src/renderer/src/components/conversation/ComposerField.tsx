// The text field shared by both composers: mentions menu, reply/edit banner,
// Enter to send, paste and drop to upload.
import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { RoomSummary } from "@/core/types";
import { MentionMenu } from "./MentionMenu";
import type { useComposerState } from "./useComposerState";

export function placeholder(room: RoomSummary): string {
  if (room.kind === "dm" || room.kind === "agent") return `Message ${room.name}…`;
  return "Message everyone…";
}

interface Props {
  room: RoomSummary;
  s: ReturnType<typeof useComposerState>;
  upload: (files: FileList | File[]) => Promise<void>;
  className: string;
  textareaClass: string;
  children?: ReactNode;
  /** Laid out beside the text (the quiet composer's send arrow) instead of below it. */
  inline?: boolean;
}

export function ComposerField({ room, s, upload, className, textareaClass, children, inline }: Props) {
  return (
    <div
      className={className}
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
          <button type="button" aria-label="Cancel" onClick={() => s.bus.clear()} className="rounded p-0.5 hover:bg-hover">
            <X size={14} />
          </button>
        </div>
      )}
      <div className={inline ? "flex items-end" : ""}>
        <textarea
          ref={s.inputRef}
          value={s.text}
          rows={1}
          aria-label={placeholder(room)}
          placeholder={placeholder(room)}
          onChange={(e) => s.change(e.target.value, e.target.selectionStart)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (!files.length) return;
            e.preventDefault();
            void upload(files);
          }}
          onKeyDown={(e) => {
            if (s.mentionKey(e)) return;
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void s.send();
            }
            if (e.key === "Escape" && (s.reply || s.editing)) s.bus.clear();
          }}
          className={`scroll-thin block resize-none bg-transparent text-[16px] leading-[24px] text-ink outline-none placeholder:text-muted ${inline ? "min-w-0 flex-1" : "w-full"} ${textareaClass}`}
        />
        {inline && children}
      </div>
      {!inline && children}
    </div>
  );
}
