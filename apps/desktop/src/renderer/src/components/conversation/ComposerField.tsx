// The text field shared by both composers: mentions menu, reply/edit banner,
// Enter to send, the tray of files about to be sent, paste and drop to add
// files, and room for the voice-message bar.
import { ImagePlus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { isOneToOne } from "@/core/room-model";
import { config } from "@/core/config";
import type { RoomSummary } from "@/core/types";
import { MentionMenu } from "./MentionMenu";
import type { useComposerState } from "./useComposerState";

export function placeholder(room: RoomSummary): string {
  if (isOneToOne(room.kind)) return `Message ${room.name}…`;
  return "Message everyone…";
}

interface Props {
  room: RoomSummary;
  s: ReturnType<typeof useComposerState>;
  /** Files pasted or dropped. */
  onFiles: (files: File[]) => void;
  /** Enter: sends the text (and anything in the tray). */
  onSubmit: () => void;
  className: string;
  textareaClass: string;
  /** The tray of staged files, above the text. */
  tray?: ReactNode;
  /** Before the text (the quiet composer's attach button). */
  leading?: ReactNode;
  /** Shown instead of the text field, e.g. while recording a voice message. */
  replace?: ReactNode;
  /** Placeholder while files are staged. */
  captioning?: boolean;
  children?: ReactNode;
  /** Laid out beside the text (the quiet composer's send arrow) instead of below it. */
  inline?: boolean;
  /** Instead of "Message …" (e.g. "Reply in thread…"). */
  placeholder?: string;
}

const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

export function ComposerField({ room, s, onFiles, onSubmit, className, textareaClass, tray, leading, replace, captioning, children, inline, placeholder: hint }: Props) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={`${className} ${dragging ? "!border-accent/60 ring-4 ring-accent/10" : ""}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-[inherit] bg-surface/90 text-[14px] font-medium text-accent">
          <ImagePlus size={18} /> Drop to add to your message
        </div>
      )}
      <MentionMenu groups={s.groups} index={s.index} onPick={s.pick} onHover={s.setIndex} />
      {s.appLine && (
        <p data-app-pick-line="" className="border-b border-line-soft px-3.5 py-1.5 text-[12.5px] text-muted">
          {s.appLine}
        </p>
      )}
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
      {!replace && tray}
      {replace ?? (
        <>
          <div className={inline ? "flex items-end" : ""}>
            {inline && leading}
            <div className={`relative ${inline ? "min-w-0 flex-1" : "w-full"}`}>
            <textarea
              ref={s.inputRef}
              value={s.text}
              rows={1}
              aria-label={hint ?? placeholder(room)}
              placeholder={captioning ? "Add a caption…" : (hint ?? placeholder(room))}
              onChange={(e) => s.change(e.target.value, e.target.selectionStart)}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (!files.length) return;
                e.preventDefault();
                onFiles(files);
              }}
              onKeyDown={(e) => {
                if (s.mentionKey(e)) return;
                if (e.key === "ArrowUp" && (config.platform === "darwin" ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && s.editLast()) return e.preventDefault();
                if (s.historyKey(e)) return e.preventDefault();
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  onSubmit();
                }
                if (e.key === "Escape" && (s.reply || s.editing)) s.bus.clear();
              }}
              className={`scroll-thin block w-full resize-none bg-transparent text-[16px] leading-[24px] text-ink outline-none placeholder:text-muted ${textareaClass}`}
            />
            {s.hint && (
              // After picking an ability: what to write next, right after what's typed.
              <div aria-hidden data-ability-hint="" className={`pointer-events-none absolute inset-0 overflow-hidden text-[16px] leading-[24px] break-words whitespace-pre-wrap ${textareaClass}`}>
                <span className="invisible">{s.text}</span>
                <span className="text-faint">{s.hint}</span>
              </div>
            )}
            </div>
            {inline && children}
          </div>
          {!inline && children}
        </>
      )}
    </div>
  );
}
