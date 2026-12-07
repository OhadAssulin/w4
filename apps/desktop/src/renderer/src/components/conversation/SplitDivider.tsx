// The line between the chat and an app (or call) in split view: drag it left or
// right, arrow keys nudge it, double-click resets. The width is remembered.
import { createPortal } from "react-dom";
import { externalValue, resizeKey, useHorizontalDrag } from "@/hooks/useHorizontalDrag";

const KEY = "w4.chatWidth";
export const MIN_CHAT = 320;
export const MIN_PANEL = 360;

function read(): number | null {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

const chatWidth = externalValue(read(), (width) => {
  if (width === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, String(Math.round(width)));
});
const save = (width: number | null) => chatWidth.set(width);

/** The chat column's width in split view, or null for the default. */
export const useChatWidth = (): number | null => chatWidth.use();

/** CSS width for the chat column: the saved width, kept clear of both minimums. */
export function chatWidthStyle(width: number | null): string {
  return width === null ? "clamp(360px, 40%, 470px)" : `clamp(${MIN_CHAT}px, ${width}px, calc(100% - ${MIN_PANEL}px))`;
}

export function SplitDivider({ container }: { container: React.RefObject<HTMLElement | null> }) {
  const width = useChatWidth();
  const clamp = (w: number) => {
    const total = container.current?.clientWidth ?? 1200;
    return Math.max(MIN_CHAT, Math.min(w, total - MIN_PANEL));
  };
  const chatNow = () => container.current?.firstElementChild?.getBoundingClientRect().width ?? 420;
  const { dragging, onPointerDown } = useHorizontalDrag(container, (x) => save(clamp(x)));
  const onKey = (e: React.KeyboardEvent) => resizeKey(e, [24, 80], (by) => save(clamp(chatNow() + by)), () => save(null));
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat and app"
        aria-valuenow={Math.round(width ?? chatNow())}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={onPointerDown}
        onDoubleClick={() => save(null)}
        onKeyDown={onKey}
        className="group/split relative z-10 -mx-[3px] w-[6px] shrink-0 cursor-col-resize outline-none"
      >
        <span
          className={`absolute inset-y-0 left-1/2 -translate-x-1/2 transition-[width,background-color] ${
            dragging ? "w-[3px] bg-accent" : "w-px bg-line-soft group-hover/split:w-[3px] group-hover/split:bg-accent-soft group-focus-visible/split:w-[3px] group-focus-visible/split:bg-accent"
          }`}
        />
      </div>
      {/* While dragging, a cover keeps the app's iframe from swallowing the pointer. */}
      {dragging && createPortal(<div className="fixed inset-0 z-[80] cursor-col-resize" />, document.body)}
    </>
  );
}
