// A media message in the timeline: the right player or preview for its kind,
// with the sender's caption under it.
import type { Attachment } from "@/core/types";
import { FileAttachment } from "./FileAttachment";
import { ImageAttachment, VideoAttachment } from "./VisualMedia";
import { VoicePlayer } from "./VoicePlayer";

/** Photos and videos sit edge to edge in their bubble. */
export const isVisual = (a: Attachment | null | undefined) => a?.kind === "image" || a?.kind === "video";

export function AttachmentView({ a, sender }: { a: Attachment; sender?: string }) {
  const visual = isVisual(a);
  return (
    <div className="flex flex-col">
      {a.kind === "image" && <ImageAttachment a={a} sender={sender} />}
      {a.kind === "video" && <VideoAttachment a={a} sender={sender} />}
      {a.kind === "voice" && <VoicePlayer attachment={a} />}
      {a.kind === "audio" && (
        <div>
          <p className="mb-1.5 truncate text-[13px] font-medium text-ink-2" title={a.name}>
            {a.name}
          </p>
          <VoicePlayer attachment={a} />
        </div>
      )}
      {a.kind === "file" && <FileAttachment a={a} />}
      {a.caption && (
        <p className={`selectable text-[15px] leading-[22px] whitespace-pre-wrap break-words ${visual ? "max-w-[320px] px-[8px] pt-[6px] pb-[2px]" : "mt-2"}`}>{a.caption}</p>
      )}
    </div>
  );
}
