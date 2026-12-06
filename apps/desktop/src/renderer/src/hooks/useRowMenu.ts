// A sidebar row's options menu, the same on every device: its ⋯ button, a
// right-click at the cursor (Mac), or press and hold (iPhone and Android, where
// there's no hover to show ⋯ and iOS sends no contextmenu). With `drag`, the row
// also drags: press and move (mouse), or hold and move (finger).
import { useCallback, useState } from "react";
import { armTouchDrag, mouseDown, type DragSource } from "@/components/sidebar/drag/gestures";
import { useLongPress } from "./useLongPress";
import { usePhone } from "./usePhone";

export function useRowMenu(drag?: () => DragSource) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const phone = usePhone();
  const close = useCallback(() => setAnchor(null), []);
  const press = useLongPress((el, at) => {
    setAnchor(el.getBoundingClientRect());
    if (drag) armTouchDrag(el, at, drag, () => setAnchor(null));
  });
  const onContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    // Android also sends one at the end of a long press: that already opened the menu.
    if (!phone) setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  const onPointerDown = drag ? (e: React.PointerEvent<HTMLElement>) => mouseDown(e, drag) : undefined;
  return {
    anchor,
    /** For the ⋯ button: opens the menu below it. */
    openAt: (el: HTMLElement) => setAnchor(el.getBoundingClientRect()),
    close,
    /** Spread on the row's main button. */
    bind: phone ? { ...press, onContextMenu, onPointerDown } : { onContextMenu, onPointerDown },
    phone,
  };
}
