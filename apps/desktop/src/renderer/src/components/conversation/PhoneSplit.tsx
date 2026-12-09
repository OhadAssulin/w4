// A phone's split view: the app on top, the chat under it, half and half to start
// with, and the bar between them. Drag the bar to give one more room (let go near
// an edge and the other takes the screen), or tap App or Chat for it full screen.
// Full screen, the bar stays as a strip: under the app, the latest message; over
// the chat, the app's name. Tap it for both again.
import { ChevronDown, ChevronUp, Maximize2, MessageCircle, X } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { externalValue } from "@/hooks/useHorizontalDrag";
import { plainText } from "@/core/format";
import type { AppItem, RoomTimeline } from "@/core/types";
import { useUi, type Layout } from "@/stores/ui";

const KEY = "w4.phoneSplit";
/** The app's share of the height, to start with: half. */
export const DEFAULT_SHARE = 0.5;
const MIN_SHARE = 0.2;
const MAX_SHARE = 0.8;
/** Let go this near the top (or the bottom) and the chat (or the app) takes the screen. */
const SNAP = 0.15;
/** A finger that moves less than this is a tap. */
const SLOP = 6;

function read(): number {
  const v = Number(localStorage.getItem(KEY));
  return v >= MIN_SHARE && v <= MAX_SHARE ? v : DEFAULT_SHARE;
}

const share = externalValue(read(), (v) => localStorage.setItem(KEY, v.toFixed(3)));

/** The app's share of the height in split view (remembered on this device). */
export const usePhoneShare = (): number => share.use();

/** Where a bar let go at `f` (the app's share) leaves things: one full screen, or both, the app with `f`. */
export function settle(f: number): { layout: Layout; share?: number } {
  if (f < SNAP) return { layout: "chat" };
  if (f > 1 - SNAP) return { layout: "app" };
  return { layout: "split", share: Math.min(MAX_SHARE, Math.max(MIN_SHARE, f)) };
}

/**
 * The split's container (a column): its `--w4-app-share`, which the drag moves without
 * React. The app keeps room for its top, the chat for a few messages and the composer.
 */
export const splitStyle = (v: number): CSSProperties => ({ "--w4-app-share": v }) as CSSProperties;
export const APP_HEIGHT = "clamp(96px, calc(var(--w4-app-share, 0.5) * 100%), calc(100% - 190px))";

/** The latest message, for the strip under a full-screen app. */
function latestLine(timeline: RoomTimeline): string {
  for (let i = timeline.items.length - 1; i >= 0; i--) {
    const item = timeline.items[i]!;
    if (item.kind !== "message" || item.redacted || item.threadRoot) continue;
    const text = plainText(item.body).trim() || (item.attachment ? item.attachment.name : "");
    if (text) return `${item.isMine ? "You" : item.senderName}: ${text.replace(/\s+/g, " ")}`;
  }
  return "The chat";
}

interface Props {
  roomId: string;
  layout: Layout;
  /** The app showing. */
  app: AppItem;
  timeline: RoomTimeline;
  /** The split's container (see splitStyle). */
  container: React.RefObject<HTMLElement | null>;
}

/** The bar's drag: up and down moves the line between them; a tap stays a tap (on its button). */
function useBarDrag({ roomId, layout, container }: Pick<Props, "roomId" | "layout" | "container">) {
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; moved: boolean; f: number } | null>(null);
  // The click that ends a drag isn't a tap on what it ended over.
  const swallow = useRef(false);
  const fraction = (y: number) => {
    const r = container.current?.getBoundingClientRect();
    return r && r.height > 0 ? Math.min(1, Math.max(0, (y - r.top) / r.height)) : DEFAULT_SHARE;
  };
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    drag.current = { y: e.clientY, moved: false, f: share.get() };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.abs(e.clientY - d.y) < SLOP)) return;
    if (!d.moved) {
      d.moved = true;
      // Only now: a tap's click still reaches the button it was on. (A pointer that's
      // already gone can't be captured; the drag goes on without.)
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* nothing to capture */
      }
      setDragging(true);
      // From a strip: both show, and the line follows the finger.
      if (layout !== "split") useUi.getState().setLayout(roomId, "split");
    }
    d.f = fraction(e.clientY);
    container.current?.style.setProperty("--w4-app-share", String(d.f));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    swallow.current = true;
    setTimeout(() => (swallow.current = false), 0);
    setDragging(false);
    const next = settle(d.f);
    if (next.share !== undefined) share.set(next.share);
    container.current?.style.setProperty("--w4-app-share", String(share.get()));
    useUi.getState().setLayout(roomId, next.layout);
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (!swallow.current) return;
    swallow.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  return { dragging, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onClickCapture } };
}

function Grip({ dragging }: { dragging: boolean }) {
  return <span aria-hidden="true" className={`block h-[5px] w-10 rounded-full transition-colors ${dragging ? "bg-accent" : "bg-line"}`} />;
}

const pill = "flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-muted active:bg-hover";

export function PhoneSplitBar({ roomId, layout, app, timeline, container }: Props) {
  const { dragging, handlers } = useBarDrag({ roomId, layout, container });
  const ui = useUi.getState;
  const split = () => ui().setLayout(roomId, "split");
  const title = app.card.title;
  const base = "order-2 flex shrink-0 touch-none select-none bg-header";
  if (layout === "app") {
    // Under the full-screen app: the conversation, waiting.
    return (
      <div data-phone-split="app" {...handlers} className={`${base} h-[52px] flex-col items-center border-t border-line-soft`}>
        <span className="pt-1.5">
          <Grip dragging={dragging} />
        </span>
        <button type="button" onClick={split} aria-label="Show the chat with the app" className="flex min-h-0 w-full flex-1 items-center gap-2 px-4 text-left">
          <MessageCircle size={16} strokeWidth={1.8} className="shrink-0 text-accent-icon" />
          <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink-2">{latestLine(timeline)}</span>
          <ChevronUp size={17} className="shrink-0 text-muted" />
        </button>
      </div>
    );
  }
  if (layout === "chat") {
    // Over the full-screen chat: the app, out of the way.
    return (
      <div data-phone-split="chat" {...handlers} className={`${base} h-11 items-center gap-1 border-b border-line-soft pr-1.5 pl-4`}>
        <button type="button" onClick={split} aria-label={`Show ${title} with the chat`} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left">
          <NamedIcon name={app.card.icon} size={16} className="shrink-0 text-accent-icon" />
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{title}</span>
          <ChevronDown size={17} className="shrink-0 text-muted" />
        </button>
        <button type="button" aria-label={`Close ${title}`} onClick={() => ui().openAppIn(roomId, null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-muted active:bg-hover">
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>
    );
  }
  return (
    <div
      data-phone-split="split"
      {...handlers}
      onDoubleClick={() => share.set(DEFAULT_SHARE)}
      className={`${base} relative h-9 items-center justify-between border-y border-line-soft px-1.5`}
    >
      <button type="button" onClick={() => ui().setLayout(roomId, "app")} aria-label="App full screen" className={pill}>
        <Maximize2 size={12} strokeWidth={2} /> App
      </button>
      <span role="separator" aria-orientation="horizontal" aria-label="Drag to resize the app and the chat" className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 py-2">
        <Grip dragging={dragging} />
      </span>
      <button type="button" onClick={() => ui().setLayout(roomId, "chat")} aria-label="Chat full screen" className={pill}>
        Chat <Maximize2 size={12} strokeWidth={2} />
      </button>
    </div>
  );
}
