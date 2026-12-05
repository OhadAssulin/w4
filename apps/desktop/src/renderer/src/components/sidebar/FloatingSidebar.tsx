// The undocked sidebar (Arc / Dia): hidden, so the conversation or website gets
// the whole window. Move the cursor to the window's left edge and it slides out
// over the content; move away and it tucks back in. A thin strip at the edge is
// part of the layout, so it's reachable even over a website (whose native view
// would swallow the cursor otherwise). The strip must not be a window drag
// region: those get no mouse events at all (the OS takes them), so the cursor
// on the wall would never reach W4. The window drags by its headers instead.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { bridge } from "@/core/config";
import { useUi } from "@/stores/ui";
import { Sidebar } from "./Sidebar";

/** Showing, and how far it reaches into the window (websites move aside by that much). */
export const useSidebarPeek = create<{ open: boolean; right: number }>(() => ({ open: false, right: 0 }));

/** Within this many px of the window's left edge, the sidebar slides out. */
export const EDGE_PX = 8;
/** After the cursor leaves it, the sidebar waits this long before tucking in. */
const HIDE_DELAY_MS = 350;
const INSET = 8;

/** Something opened from the sidebar is still up (a menu), or you're typing in it: stay out. */
function busy(panel: HTMLElement | null): boolean {
  if (document.querySelector("[role='menu'], [data-sidebar-resizing]")) return true;
  const el = document.activeElement;
  return Boolean(panel && el && panel.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName));
}

export function FloatingSidebar() {
  const open = useSidebarPeek((s) => s.open);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const el = panel.current;
    const show = () => {
      clearTimeout(timer.current);
      if (useSidebarPeek.getState().open) return;
      useSidebarPeek.setState({ open: true, right: INSET + (el?.offsetWidth ?? 0) });
    };
    const hideSoon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (busy(el)) return hideSoon();
        useSidebarPeek.setState({ open: false, right: 0 });
      }, HIDE_DELAY_MS);
    };
    // Near the left edge (or leaving the window through it): out it comes. Well to its
    // right (the cursor brushed the edge and moved on without passing over it): back in.
    const onMove = (e: MouseEvent) => {
      if (e.clientX <= EDGE_PX) return show();
      const peek = useSidebarPeek.getState();
      if (peek.open && e.clientX > peek.right + 24 && !el?.contains(e.target as Node)) hideSoon();
    };
    const onLeaveWindow = (e: MouseEvent) => e.clientX <= EDGE_PX && show();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useSidebarPeek.getState().open && useSidebarPeek.setState({ open: false, right: 0 });
    document.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);
    window.addEventListener("keydown", onKey);
    el?.addEventListener("mouseenter", show);
    el?.addEventListener("mouseleave", hideSoon);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      window.removeEventListener("keydown", onKey);
      el?.removeEventListener("mouseenter", show);
      el?.removeEventListener("mouseleave", hideSoon);
      useSidebarPeek.setState({ open: false, right: 0 });
    };
  }, []);

  // macOS's window buttons live in the sidebar: they come and go with it.
  useEffect(() => {
    bridge.window.setTrafficLights(open);
  }, [open]);
  useEffect(() => () => bridge.window.setTrafficLights(true), []);

  // Opening a conversation from it: tuck it away (you went where you wanted).
  const view = useUi((s) => s.view);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (useSidebarPeek.getState().open && !busy(panel.current)) useSidebarPeek.setState({ open: false, right: 0 });
  }, [view]);

  return (
    <>
      <div aria-hidden="true" data-sidebar-edge="" className="no-drag h-full shrink-0 bg-sidebar" style={{ width: EDGE_PX }} />
      {/* In <body>, after the page: the window's drag regions (headers) are laid down in
          document order, so drawn over them from inside the page it would be dead up there. */}
      {createPortal(<div
        ref={panel}
        data-open={open ? "" : undefined}
        aria-label="Sidebar (undocked)"
        className={`fixed z-40 flex overflow-hidden rounded-[14px] border border-line shadow-[0_18px_50px_rgba(25,20,45,0.22)] transition-[transform,opacity] duration-200 ease-out ${
          open ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-[calc(100%+16px)] opacity-0"
        }`}
        style={{ top: INSET, bottom: INSET, left: INSET }}
      >
        <Sidebar floating />
      </div>, document.body)}
    </>
  );
}
