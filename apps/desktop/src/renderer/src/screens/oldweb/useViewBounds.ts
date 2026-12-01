import { useEffect, type RefObject } from "react";
import { bridge } from "@/core/config";

/**
 * Reports where the active tab's page should be drawn. WebContentsViews are
 * drawn above the DOM, so the caller disables this while overlays are open.
 */
export function useViewBounds(ref: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) {
      bridge.oldWeb.setBounds(null);
      return;
    }
    let frame = 0;
    const send = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        bridge.oldWeb.setBounds(r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null);
      });
    };
    const r = el.getBoundingClientRect();
    bridge.oldWeb.setBounds({ x: r.left, y: r.top, width: r.width, height: r.height });
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("resize", send);
      bridge.oldWeb.setBounds(null);
    };
  }, [ref, enabled]);
}
