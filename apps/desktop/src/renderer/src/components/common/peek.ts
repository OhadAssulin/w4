// What slides out from an edge when the cursor gets there and slides back the
// moment it leaves (the undocked sidebar, an undocked title bar): the timing they share.

/** Within this many px of the edge, it slides out. */
export const EDGE_PX = 8;
/** How long sliding out or back takes. Pages under it stay covered until it's back in (page-cover). */
export const SLIDE_MS = 200;
/** While it's busy (a menu opened from it is up, you're typing in it, a drag), how often to look again. */
const BUSY_RECHECK_MS = 150;

/** `show` now; `hide` now too, or as soon as `busy()` is over (a menu opened from it is still up). */
export function peekTimer(open: () => void, close: () => void, busy: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);
  const show = () => {
    cancel();
    open();
  };
  const hide = () => {
    cancel();
    if (busy()) timer = setTimeout(hide, BUSY_RECHECK_MS);
    else close();
  };
  return { show, hide, cancel };
}
