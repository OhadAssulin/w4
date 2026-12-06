import { useEffect, type RefObject } from "react";
import { useSidebarPeek } from "@/components/sidebar/FloatingSidebar";
import { bridge } from "@/core/config";
import { canCoverPages } from "@/core/page-cover";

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
    // The undocked sidebar is out: the page slides over by as much (a native view
    // can't go under it), keeping its width so it doesn't reflow.
    const rect = () => {
      const r = el.getBoundingClientRect();
      // (Where pages step aside for their snapshots instead, nothing moves.)
      const shift = canCoverPages() ? 0 : Math.max(0, useSidebarPeek.getState().right - r.left);
      return { x: r.left + shift, y: r.top, width: r.width, height: r.height };
    };
    const send = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = rect();
        bridge.oldWeb.setBounds(r.width > 0 && r.height > 0 ? r : null);
      });
    };
    bridge.oldWeb.setBounds(rect());
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    const unsubPeek = useSidebarPeek.subscribe(send);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      unsubPeek();
      window.removeEventListener("resize", send);
      bridge.oldWeb.setBounds(null);
    };
  }, [ref, enabled]);
}
