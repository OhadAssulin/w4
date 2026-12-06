// How a drag starts: the mouse pressed on a row and moved a few pixels; a finger
// held on a row (its menu opens) and then moved: the menu closes and the row
// follows the finger, the list doesn't scroll.
import type { DragItem } from "@/core/sidebar-drop";
import { endDrag, moveDrag, startDrag } from "./controller";

export interface DragSource {
  item: DragItem;
  label: string;
}

const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;

export function mouseDown(e: React.PointerEvent<HTMLElement>, source: () => DragSource): void {
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  const el = e.currentTarget;
  const [sx, sy] = [e.clientX, e.clientY];
  let started = false;
  const move = (ev: PointerEvent) => {
    if (started) return moveDrag(ev.clientX, ev.clientY);
    if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < MOUSE_SLOP) return;
    started = true;
    const { item, label } = source();
    startDrag(item, label, el, ev.clientX, ev.clientY, false);
  };
  const done = (drop: boolean) => () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    if (started) endDrag(drop);
  };
  const up = done(true);
  const cancel = done(false);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
}

/** After a long press: moving the finger drags (and closes the menu); lifting it without moving keeps the menu. */
export function armTouchDrag(el: HTMLElement, at: { x: number; y: number }, source: () => DragSource, closeMenu: () => void): void {
  let started = false;
  const move = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    // Held: the list mustn't scroll under the finger.
    if (e.cancelable) e.preventDefault();
    if (started) return moveDrag(t.clientX, t.clientY);
    if (Math.hypot(t.clientX - at.x, t.clientY - at.y) < TOUCH_SLOP) return;
    started = true;
    closeMenu();
    const { item, label } = source();
    startDrag(item, label, el, t.clientX, t.clientY, true);
  };
  const done = (drop: boolean) => () => {
    document.removeEventListener("touchmove", move);
    document.removeEventListener("touchend", end);
    document.removeEventListener("touchcancel", cancel);
    if (started) endDrag(drop);
  };
  const end = done(true);
  const cancel = done(false);
  document.addEventListener("touchmove", move, { passive: false });
  document.addEventListener("touchend", end);
  document.addEventListener("touchcancel", cancel);
}
