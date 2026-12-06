// A tooltip that shows quickly and reliably (the system's `title` waits, and
// shows nothing over a window's drag area): beside an icon in a narrow sidebar,
// under the logo.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Side = "right" | "bottom";

/** Spread `bind` on the element; render `tip` anywhere. */
export function useTooltip(text: ReactNode, side: Side = "right", delay = 250) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setAt(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!at) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("mousedown", hide, true);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("mousedown", hide, true);
    };
  }, [at, hide]);
  const show = (el: HTMLElement) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAt(el.getBoundingClientRect()), delay);
  };
  const bind = {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget),
    onMouseLeave: hide,
    onFocus: (e: React.FocusEvent<HTMLElement>) => show(e.currentTarget),
    onBlur: hide,
  };
  const tip = at && text ? createPortal(<Tip at={at} side={side} text={text} />, document.body) : null;
  return { bind, tip };
}

/** Beside (or under) `at`, kept inside the window. */
function Tip({ at, side, text }: { at: DOMRect; side: Side; text: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const left = side === "right" ? at.right + 8 : at.left + at.width / 2 - w / 2;
    const top = side === "right" ? at.top + at.height / 2 - h / 2 : at.bottom + 6;
    setPos({ left: Math.max(8, Math.min(left, window.innerWidth - w - 8)), top: Math.max(8, Math.min(top, window.innerHeight - h - 8)) });
  }, [at, side]);
  return (
    // Drawn over the page like a menu: a website steps aside for its snapshot while it shows (page-cover).
    <div
      ref={ref}
      data-tooltip=""
      role="tooltip"
      className="pointer-events-none fixed z-[90] max-w-[260px] rounded-[7px] bg-dark px-2.5 py-1 text-[12.5px] leading-[17px] font-medium whitespace-nowrap text-white shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)]"
      style={pos ?? { left: -9999, top: -9999 }}
    >
      {text}
    </div>
  );
}
