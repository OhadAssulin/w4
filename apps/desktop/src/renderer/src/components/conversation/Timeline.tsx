import { ArrowDown } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { paginate } from "@/core/matrix/engine";
import { isGroupKind } from "@/core/room-model";
import { assignNameColors, nameColor } from "@/core/name-colors";
import { buildRows, type TimelineRow } from "@/core/timeline-model";
import { scrollAction } from "@/core/timeline-scroll";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useNow } from "@/hooks/useNow";
import { useTheme } from "@/core/theme";
import { useSession } from "@/stores/session";
import { AppCardView } from "./AppCardView";
import { useRevealEvent } from "./reveal";
import { BubbleContext, type BubbleContextValue } from "./bubble-context";
import { CallEventRow } from "./CallEventRow";
import { ApprovalCard } from "./ApprovalCard";
import { EmptyTimeline } from "./EmptyTimeline";
import { DaySeparator, MandateRow, SpendRow, SystemLine } from "./LedgerRows";
import { MessageRow, UndecryptableRow } from "./MessageRow";
import { TypingBubble } from "./TypingBubble";
import { useSelectionMenu } from "./selection-menu";

/** One timeline row (also used by the thread panel). */
export function Row({ row, roomId, timeline }: { row: TimelineRow; roomId: string; timeline: RoomTimeline }) {
  if (row.type === "day") return <DaySeparator label={row.label} />;
  const { item, showHeader } = row;
  switch (item.kind) {
    case "message":
      return <MessageRow roomId={roomId} item={item} showHeader={showHeader} />;
    case "app":
      return <AppCardView roomId={roomId} item={item} showHeader={showHeader} />;
    case "approval":
      return <ApprovalCard roomId={roomId} item={item} showHeader={showHeader} />;
    case "spend":
      return <SpendRow item={item} />;
    case "mandate":
      return <MandateRow item={item} mandates={timeline.mandates} spends={timeline.spends} />;
    case "system":
      return <SystemLine item={item} />;
    case "undecryptable":
      return <UndecryptableRow item={item} showHeader={showHeader} />;
    case "call":
      return <CallEventRow roomId={roomId} item={item} />;
  }
}

function TimelineSkeleton() {
  return (
    <div className="space-y-6 px-6 pt-8" aria-label="Loading messages">
      {[220, 300, 180].map((w, i) => (
        <div key={i} className={i === 1 ? "pl-[34px]" : "pr-4"}>
          <div className="mb-2 flex items-center gap-2">
            <div className="skeleton h-6 w-6 rounded-full" />
            <div className="skeleton h-3 w-16" />
          </div>
          <div className="skeleton h-14 rounded-[10px]" style={{ maxWidth: w + 120 }} />
        </div>
      ))}
    </div>
  );
}

/** Groups name senders; everyone but you gets a colour of their own in this conversation. */
export function useBubbleValue(room: RoomSummary): BubbleContextValue {
  const me = useSession((s) => s.userId);
  const ids = room.members.map((m) => m.userId).filter((id) => id !== me).join("\n");
  return useMemo(() => {
    const colors = assignNameColors(ids ? ids.split("\n") : []);
    return { group: isGroupKind(room.kind), nameColor: (userId: string) => nameColor(colors.get(userId), userId) };
  }, [room.kind, ids]);
}

export function Timeline({ room, timeline, narrow }: { room: RoomSummary; timeline: RoomTimeline; narrow: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prevHeight = useRef(0);
  const prevFirst = useRef<string | null>(null);
  const prevLast = useRef<string | null>(null);
  const [showJump, setShowJump] = useState(false);
  const selection = useSelectionMenu(room.roomId, ref);
  const now = useNow(60_000);
  const rows = useMemo(() => buildRows(timeline.items, now), [timeline.items, now]);
  const roomId = room.roomId;
  const { modern } = useTheme();
  const bubble = useBubbleValue(room);

  useEffect(() => {
    atBottom.current = true;
    prevFirst.current = null;
    prevLast.current = null;
  }, [roomId]);

  // Keep the view pinned to the bottom for new messages; keep position when older ones load above.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first = timeline.items[0]?.key ?? null;
    const lastItem = timeline.items.at(-1);
    const last = lastItem?.key ?? null;
    const action = scrollAction(
      { atBottom: atBottom.current, first: prevFirst.current, last: prevLast.current },
      { first, last, lastIsMine: Boolean(lastItem?.isMine) },
    );
    if (action === "bottom") el.scrollTop = el.scrollHeight;
    else if (action === "keep") el.scrollTop += el.scrollHeight - prevHeight.current;
    prevHeight.current = el.scrollHeight;
    prevFirst.current = first;
    prevLast.current = last;
  }, [timeline.items]);

  useRevealEvent(roomId, ref, atBottom);

  // Layout switches resize the column: stay at the latest message.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setShowJump(!atBottom.current && el.scrollHeight - el.scrollTop - el.clientHeight > 400);
    prevHeight.current = el.scrollHeight;
    if (el.scrollTop < 300 && timeline.canPaginate && !timeline.paginating) void paginate(roomId);
  }, [roomId, timeline.canPaginate, timeline.paginating]);

  // Fill the viewport with history when the room has only a few loaded events.
  useEffect(() => {
    const el = ref.current;
    if (el && timeline.loaded && timeline.canPaginate && !timeline.paginating && el.scrollHeight <= el.clientHeight + 100) {
      void paginate(roomId);
    }
  }, [roomId, timeline.loaded, timeline.canPaginate, timeline.paginating, rows.length]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={ref} onScroll={onScroll} onContextMenu={selection.onContextMenu} className="scroll-thin h-full overflow-y-auto [overflow-anchor:none]" role="log" aria-label={`Messages in ${room.name}`}>
        {/* Bubbles (W4, Dark) reach the column's sides, like WhatsApp: yours on the right, everyone else's on the left. */}
        <div className={`mx-auto pb-6 ${narrow ? "max-w-none px-3" : modern ? "max-w-none px-5 max-[700px]:px-2.5" : "max-w-[760px] px-8 max-[700px]:px-4"}`}>
          {timeline.paginating && <p className="pt-4 text-center text-[12px] text-faint">Loading earlier messages…</p>}
          {!timeline.loaded ? (
            <TimelineSkeleton />
          ) : rows.length === 0 && !timeline.canPaginate ? (
            <EmptyTimeline room={room} />
          ) : (
            <BubbleContext.Provider value={bubble}>
              {rows.map((row) => (
                <Row key={row.key} row={row} roomId={roomId} timeline={timeline} />
              ))}
            </BubbleContext.Provider>
          )}
          {timeline.loaded && (
            <BubbleContext.Provider value={bubble}>
              <TypingBubble room={room} group={bubble.group} />
            </BubbleContext.Provider>
          )}
        </div>
      </div>
      {selection.menu}
      {showJump && (
        <button
          type="button"
          onClick={() => ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" })}
          className="animate-fade-up absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink-2 shadow-[0_6px_16px_-8px_rgba(37,25,52,0.35)]"
        >
          <ArrowDown size={13} /> Latest messages
        </button>
      )}
    </div>
  );
}
