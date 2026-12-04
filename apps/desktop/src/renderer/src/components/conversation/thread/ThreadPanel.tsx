import { MessagesSquare, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { IconButton } from "@/components/common/Button";
import { buildRows } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useNow } from "@/hooks/useNow";
import { useUi } from "@/stores/ui";
import { BubbleContext } from "../bubble-context";
import { useReadOnly } from "../read-only";
import { Row } from "../Timeline";
import { ThreadComposer } from "./ThreadComposer";

/** A thread beside the conversation (Slack-style): the message, its replies, and a reply box. */
export function ThreadPanel({ room, timeline, rootId }: { room: RoomSummary; timeline: RoomTimeline; rootId: string }) {
  const root = timeline.items.find((i) => i.id === rootId);
  const replies = useMemo(() => timeline.threads[rootId] ?? [], [timeline.threads, rootId]);
  const now = useNow(60_000);
  const rootRows = useMemo(() => (root ? buildRows([{ ...root, thread: undefined }], now) : []), [root, now]);
  const replyRows = useMemo(() => buildRows(replies, now).filter((r) => r.type !== "day"), [replies, now]);
  const scroller = useRef<HTMLDivElement>(null);
  // Many people in a thread: name each sender, like a group.
  const bubble = useMemo(() => ({ group: true }), []);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [replies.length]);
  const close = () => useUi.getState().showThread(room.roomId, null);
  const readOnly = useReadOnly();

  return (
    <aside className="animate-fade-up flex w-[420px] shrink-0 flex-col border-l border-line bg-bg max-[1100px]:w-[360px]" aria-label="Thread">
      <header className="flex h-[54px] shrink-0 items-center gap-2.5 border-b border-line-soft bg-header pr-3 pl-5">
        <MessagesSquare size={17} className="text-accent-icon" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-[19px] font-semibold text-ink">Thread</h2>
          <p className="truncate text-[12px] text-muted">{room.name}</p>
        </div>
        <IconButton label="Close thread" onClick={close}>
          <X size={17} />
        </IconButton>
      </header>
      <div ref={scroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4" role="log" aria-label="Thread messages">
        {!root ? (
          <p className="pt-8 text-center text-[13px] text-muted">This message isn't loaded anymore. Scroll up in the conversation to find it.</p>
        ) : (
          <BubbleContext.Provider value={bubble}>
            {rootRows.map((row) => (
              <Row key={row.key} row={row} roomId={room.roomId} timeline={timeline} />
            ))}
            <div className="my-3 flex items-center gap-3 text-[12px] text-muted">
              <span>{replies.length ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}` : "No replies yet"}</span>
              <span className="h-px flex-1 bg-line-soft" />
            </div>
            {replyRows.map((row) => (
              <Row key={row.key} row={row} roomId={room.roomId} timeline={timeline} />
            ))}
          </BubbleContext.Provider>
        )}
      </div>
      {root && !readOnly && <ThreadComposer room={room} root={root.id} latest={replies.at(-1)?.id ?? root.id} />}
    </aside>
  );
}
