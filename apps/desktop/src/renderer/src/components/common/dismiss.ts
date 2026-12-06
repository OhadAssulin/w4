// How every menu closes (Menu, and popovers that are menus): a click anywhere
// outside it, the window losing focus (switching apps), and the cursor going
// about a centimetre away from it and from what opened it. While a menu is
// open, apps' frames don't take the mouse (styles: html:has([role=menu])), so
// a click on an app closes the menu too and the cursor over it is still seen.
import { useEffect, type RefObject } from "react";

/** About 1 cm away (CSS pixels are 1/96 inch). */
export const AWAY_PX = 38;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far a point is from a box (0 inside it). */
export function distanceTo(box: Box, x: number, y: number): number {
  const dx = Math.max(box.left - x, 0, x - box.right);
  const dy = Math.max(box.top - y, 0, y - box.bottom);
  return Math.hypot(dx, dy);
}

/**
 * Has the cursor gone away? Only once it's been near (a menu opened from the
 * keyboard with the mouse elsewhere stays until the cursor comes and leaves).
 */
export function awayWatcher(startsNear: boolean): (distance: number) => boolean {
  let near = startsNear;
  return (distance) => {
    if (distance <= AWAY_PX) near = true;
    return near && distance > AWAY_PX;
  };
}

// Where the cursor last was (a menu opened by a click starts with it near).
let pointer: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  const track = (e: MouseEvent) => (pointer = { x: e.clientX, y: e.clientY });
  window.addEventListener("mousemove", track, { capture: true, passive: true });
  window.addEventListener("mousedown", track, { capture: true, passive: true });
}

interface Options {
  /** What opened it (the button, or the right-click's point). */
  anchor: DOMRect;
  /** Close when the cursor goes about 1 cm away (menus). */
  away: boolean;
  /** The outside press that closes it. */
  press: "mousedown" | "pointerdown";
}

export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: () => void, { anchor, away, press }: Options): void {
  useEffect(() => {
    const zone = (x: number, y: number) => {
      const box = ref.current?.getBoundingClientRect();
      return Math.min(distanceTo(anchor, x, y), box ? distanceTo(box, x, y) : Infinity);
    };
    const gone = awayWatcher(pointer !== null && zone(pointer.x, pointer.y) <= AWAY_PX);
    const onPress = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    const onMove = (e: MouseEvent) => gone(zone(e.clientX, e.clientY)) && onClose();
    // Out of the window: where it left tells whether that was away from the menu.
    const onLeave = (e: MouseEvent) => gone(zone(e.clientX, e.clientY)) && onClose();
    window.addEventListener(press, onPress, true);
    window.addEventListener("blur", onClose);
    if (away) {
      document.addEventListener("mousemove", onMove);
      document.documentElement.addEventListener("mouseleave", onLeave);
    }
    return () => {
      window.removeEventListener(press, onPress, true);
      window.removeEventListener("blur", onClose);
      document.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [ref, onClose, anchor, away, press]);
}
