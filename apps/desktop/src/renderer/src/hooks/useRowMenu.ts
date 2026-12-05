// A sidebar row's options menu, the same on every device: its ⋯ button, a
// right-click at the cursor (Mac), or press and hold (iPhone and Android, where
// there's no hover to show ⋯ and iOS sends no contextmenu).
import { useCallback, useState } from "react";
import { useLongPress } from "./useLongPress";
import { usePhone } from "./usePhone";

export function useRowMenu() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const phone = usePhone();
  const press = useLongPress((el) => setAnchor(el.getBoundingClientRect()));
  const close = useCallback(() => setAnchor(null), []);
  const onContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    // Android also sends one at the end of a long press: that already opened the menu.
    if (!phone) setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  return {
    anchor,
    /** For the ⋯ button: opens the menu below it. */
    openAt: (el: HTMLElement) => setAnchor(el.getBoundingClientRect()),
    close,
    /** Spread on the row's main button. */
    bind: phone ? { ...press, onContextMenu } : { onContextMenu },
    phone,
  };
}
