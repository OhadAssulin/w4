// A divider you drag sideways (or nudge with the arrow keys) to resize something,
// and the remembered width it sets, which components watch.
import { useState, useSyncExternalStore } from "react";

/** A value outside React that components re-render on; `persist` saves each new one before they hear of it. */
export function externalValue<T>(initial: T, persist: (value: T) => void) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  };
  return {
    get: (): T => value,
    set(next: T): void {
      value = next;
      persist(next);
      for (const cb of listeners) cb();
    },
    use: (): T => useSyncExternalStore(subscribe, () => value),
  };
}

/** Pointer drag on a divider: `onMove` gets the pointer's distance from `origin`'s left edge. */
export function useHorizontalDrag(origin: React.RefObject<HTMLElement | null>, onMove: (x: number) => void) {
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const left = origin.current?.getBoundingClientRect().left ?? 0;
    setDragging(true);
    const move = (ev: PointerEvent) => onMove(ev.clientX - left);
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return { dragging, onPointerDown };
}

/** ← → nudge by `small` (`big` with shift), Home or ↵ reset; other keys pass through. */
export function resizeKey(e: React.KeyboardEvent, [small, big]: [number, number], nudge: (by: number) => void, reset: () => void): void {
  const step = e.shiftKey ? big : small;
  if (e.key === "ArrowLeft") nudge(-step);
  else if (e.key === "ArrowRight") nudge(step);
  else if (e.key === "Home" || e.key === "Enter") reset();
  else return;
  e.preventDefault();
}
