// The undocked sidebar (Arc / Dia): hidden, so the conversation or website gets
// the whole window. Move the cursor to the window's left edge and it slides out
// over the content; the moment the cursor passes its right border, it slides back in. A thin strip at the edge is
// part of the layout, so it's reachable even over a website (whose native view
// would swallow the cursor otherwise). The strip must not be a window drag
// region: those get no mouse events at all (the OS takes them), so the cursor
// on the wall would never reach W4. The window drags by its headers instead.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { EDGE_PX, peekTimer, SLIDE_MS } from "@/components/common/peek";
import { bridge } from "@/core/config";
import { Sidebar } from "./Sidebar";

/** Showing, and how far it reaches into the window (websites move aside by that much). */
export const useSidebarPeek = create<{ open: boolean; right: number }>(() => ({ open: false, right: 0 }));

const INSET = 8;

/** Something opened from the sidebar is still up (a menu), you're dragging from it, or typing in it: stay out. */
function busy(panel: HTMLElement | null): boolean {
  if (document.querySelector("[role='menu'], [data-sidebar-resizing]")) return true;
  if (document.documentElement.classList.contains("w4-dragging")) return true;
  const el = document.activeElement;
  return Boolean(panel && el && panel.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName));
}

export function FloatingSidebar() {
  const open = useSidebarPeek((s) => s.open);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = panel.current;
    const { show, hide, cancel } = peekTimer(
      () => !useSidebarPeek.getState().open && useSidebarPeek.setState({ open: true, right: INSET + (el?.offsetWidth ?? 0) }),
      () => useSidebarPeek.setState({ open: false, right: 0 }),
      () => busy(el),
    );
    // Near the left edge (or leaving the window through it): out it comes. It goes back in
    // only once the cursor is past its right border, at once. Anywhere else in its column it
    // stays, even when the page says the cursor left it: a website under it is still on top
    // for a moment while it slides out, and passing over that is "leaving" the sidebar.
    // (offsetWidth: its width without the slide's transform.)
    const pastRight = (x: number) => x > INSET + (el?.offsetWidth ?? 0);
    const onMove = (e: MouseEvent) => {
      if (e.clientX <= EDGE_PX) return show();
      if (useSidebarPeek.getState().open && pastRight(e.clientX) && !el?.contains(e.target as Node)) hide();
    };
    const onLeave = (e: MouseEvent) => pastRight(e.clientX) && hide();
    const onLeaveWindow = (e: MouseEvent) => e.clientX <= EDGE_PX && show();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useSidebarPeek.getState().open && useSidebarPeek.setState({ open: false, right: 0 });
    document.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);
    window.addEventListener("keydown", onKey);
    el?.addEventListener("mouseenter", show);
    el?.addEventListener("mouseleave", onLeave);
    return () => {
      cancel();
      document.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      window.removeEventListener("keydown", onKey);
      el?.removeEventListener("mouseenter", show);
      el?.removeEventListener("mouseleave", onLeave);
      useSidebarPeek.setState({ open: false, right: 0 });
    };
  }, []);

  // macOS's window buttons live in the sidebar: they come and go with it.
  useEffect(() => {
    bridge.window.setTrafficLights(open);
  }, [open]);
  useEffect(() => () => bridge.window.setTrafficLights(true), []);

  return (
    <>
      <div aria-hidden="true" data-sidebar-edge="" className="no-drag h-full shrink-0 bg-sidebar" style={{ width: EDGE_PX }} />
      {/* In <body>, after the page: the window's drag regions (headers) are laid down in
          document order, so drawn over them from inside the page it would be dead up there. */}
      {createPortal(<div
        ref={panel}
        data-open={open ? "" : undefined}
        aria-label="Sidebar (undocked)"
        className={`fixed z-40 flex overflow-hidden rounded-[14px] border border-line shadow-[0_18px_50px_rgba(25,20,45,0.22)] transition-[transform,opacity] ease-out ${
          open ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-[calc(100%+16px)] opacity-0"
        }`}
        style={{ top: INSET, bottom: INSET, left: INSET, transitionDuration: `${SLIDE_MS}ms` }}
      >
        <Sidebar floating />
      </div>, document.body)}
    </>
  );
}
