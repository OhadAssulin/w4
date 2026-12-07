// A thread's message, its replies and the reply box: beside the conversation
// (ThreadPanel) or filling a topic area of a room layout.
import { useLayoutEffect, useMemo, useRef } from "react";
import { buildRows } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useNow } from "@/hooks/useNow";
import { BubbleContext } from "../bubble-context";
import { useReadOnly } from "../read-only";
import { Row, useBubbleValue } from "../Timeline";
import { ThreadComposer } from "./ThreadComposer";

export function ThreadBody({ room, timeline, rootId, label = "Thread messages" }: { room: RoomSummary; timeline: RoomTimeline; rootId: string; label?: string }) {
  const root = timeline.items.find((i) => i.id === rootId);
  const replies = useMemo(() => timeline.threads[rootId] ?? [], [timeline.threads, rootId]);
  const now = useNow(60_000);
  const rootRows = useMemo(() => (root ? buildRows([{ ...root, thread: undefined }], now) : []), [root, now]);
  const replyRows = useMemo(() => buildRows(replies, now).filter((r) => r.type !== "day"), [replies, now]);
  const scroller = useRef<HTMLDivElement>(null);
  // Many people in a thread: name each sender (in their colours in the conversation), like a group.
  const colors = useBubbleValue(room);
  const bubble = useMemo(() => ({ ...colors, group: true }), [colors]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [replies.length]);
  const readOnly = useReadOnly();
  return (
    <>
      <div ref={scroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4" role="log" aria-label={label}>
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
    </>
  );
}
