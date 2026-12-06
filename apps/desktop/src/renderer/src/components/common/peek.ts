// What slides out from an edge when the cursor gets there and tucks back when it
// leaves (the undocked sidebar, an undocked title bar): the timing they share.

/** Within this many px of the edge, it slides out. */
export const EDGE_PX = 8;
/** After the cursor leaves it, it waits this long before tucking back. */
const HIDE_DELAY_MS = 350;

/** `show` now; `hideSoon` after a pause, waiting longer while `busy()` (a menu opened from it is still up). */
export function peekTimer(open: () => void, close: () => void, busy: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);
  const show = () => {
    cancel();
    open();
  };
  const hideSoon = () => {
    cancel();
    timer = setTimeout(() => (busy() ? hideSoon() : close()), HIDE_DELAY_MS);
  };
  return { show, hideSoon, cancel };
}
