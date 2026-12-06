// The line between the sidebar and the conversation: drag it, arrow keys
// nudge it, double-click resets. The width is remembered on this device.
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { COMPACT_SNAP, COMPACT_WIDTH } from "./compact";

const KEY = "w4.sidebarWidth";
export const MIN_SIDEBAR = COMPACT_WIDTH;
export const MAX_SIDEBAR = 460;
const listeners = new Set<() => void>();

/** Narrow enough, it snaps to icons only (compact.ts); otherwise any width up to the most. */
export const clampSidebar = (w: number) => (w < COMPACT_SNAP ? COMPACT_WIDTH : Math.round(Math.min(MAX_SIDEBAR, w)));

function read(): number | null {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? clampSidebar(v) : null;
}
let current = read();

function save(width: number | null): void {
  current = width === null ? null : clampSidebar(width);
  if (current === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, String(current));
  for (const cb of listeners) cb();
}

/** The sidebar's width, or null for the theme's default. */
export function useSidebarWidth(): number | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export function SidebarResizer({ aside, fallback }: { aside: React.RefObject<HTMLElement | null>; fallback: number }) {
  const [dragging, setDragging] = useState(false);
  const width = useSidebarWidth() ?? fallback;
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const left = aside.current?.getBoundingClientRect().left ?? 0;
    setDragging(true);
    const move = (ev: PointerEvent) => save(ev.clientX - left);
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 60 : 16;
    if (e.key === "ArrowLeft") save(width - step);
    else if (e.key === "ArrowRight") save(width + step);
    else if (e.key === "Home" || e.key === "Enter") save(null);
    else return;
    e.preventDefault();
  };
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the sidebar"
        aria-valuenow={width}
        aria-valuemin={MIN_SIDEBAR}
        aria-valuemax={MAX_SIDEBAR}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={onPointerDown}
        onDoubleClick={() => save(null)}
        onKeyDown={onKey}
        className="group/side no-drag absolute inset-y-0 -right-[4px] z-30 w-[8px] cursor-col-resize outline-none"
      >
        <span
          className={`absolute inset-y-0 left-1/2 -translate-x-1/2 transition-[width,background-color] ${
            dragging ? "w-[3px] bg-accent" : "w-0 group-hover/side:w-[3px] group-hover/side:bg-accent-soft group-focus-visible/side:w-[3px] group-focus-visible/side:bg-accent"
          }`}
        />
      </div>
      {/* While dragging, a cover keeps apps and pages from swallowing the pointer. */}
      {dragging && createPortal(<div data-sidebar-resizing="" className="fixed inset-0 z-[80] cursor-col-resize" />, document.body)}
    </>
  );
}
