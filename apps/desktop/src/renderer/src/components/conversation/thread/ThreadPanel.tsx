import { ChevronLeft, MessagesSquare, Sparkles, X } from "lucide-react";
import { summarizeConversation } from "@/core/ai/conversation";
import { useAi } from "@/core/ai/store";
import { IconButton } from "@/components/common/Button";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";
import { ThreadBody } from "./ThreadBody";

/** A thread beside the conversation (Slack-style; full screen on a phone): the message, its replies, and a reply box. */
export function ThreadPanel({ room, timeline, rootId }: { room: RoomSummary; timeline: RoomTimeline; rootId: string }) {
  const close = () => useUi.getState().showThread(room.roomId, null);
  // On a phone the thread takes the screen; Back returns to the conversation.
  const phone = usePhone();
  const canSummarize = useAi((s) => s.can("summaries"));

  return (
    <aside
      className={`flex flex-col bg-bg ${phone ? "absolute inset-0 z-20" : "animate-fade-up w-[420px] shrink-0 border-l border-line max-[1100px]:w-[360px]"}`}
      aria-label="Thread"
    >
      <header className={`flex h-[54px] shrink-0 items-center gap-2.5 border-b border-line-soft bg-header pr-3 ${phone ? "pl-3" : "pl-5"}`}>
        {phone ? (
          <button type="button" aria-label="Back to the conversation" onClick={close} className="-ml-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-[8px] text-accent">
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
        ) : (
          <MessagesSquare size={17} className="text-accent-icon" />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-[19px] font-semibold text-ink">Thread</h2>
          <p className="truncate text-[12px] text-muted">{room.name}</p>
        </div>
        {canSummarize && (
          <IconButton label="Summarize thread" onClick={() => summarizeConversation(room.roomId, rootId)}>
            <Sparkles size={16} />
          </IconButton>
        )}
        {!phone && (
          <IconButton label="Close thread" onClick={close}>
            <X size={17} />
          </IconButton>
        )}
      </header>
      <ThreadBody room={room} timeline={timeline} rootId={rootId} />
    </aside>
  );
}
