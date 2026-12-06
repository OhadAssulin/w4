// Press and hold (touch): fires once after `ms` unless the finger moves or lifts.
// Lifting the finger after it fired isn't also a tap (no click on what's under it).
import { useRef } from "react";

export function useLongPress(onLongPress: (target: HTMLElement, at: { x: number; y: number }) => void, ms = 420) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  return {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      fired.current = false;
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return cancel();
      const target = e.currentTarget;
      const at = { x: t.clientX, y: t.clientY };
      start.current = at;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        fired.current = true;
        navigator.vibrate?.(10);
        onLongPress(target, at);
      }, ms);
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      const t = e.touches[0];
      if (t && start.current && Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 8) cancel();
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      if (fired.current && e.cancelable) e.preventDefault();
      fired.current = false;
      cancel();
    },
    onTouchCancel: cancel,
  };
}
