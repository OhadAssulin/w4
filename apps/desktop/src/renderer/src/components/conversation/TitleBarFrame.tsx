// A conversation's or a website's title bar, docked or undocked (like the sidebar,
// on this device: one choice for every conversation, another for every website).
// Undocked it's hidden and the conversation or page gets the room; move the cursor
// to the top and it slides down over it; the moment the cursor leaves it, it slides
// back up. Right-click it, or press your shortcut (⇧⌘B), to choose. Phones keep it (no hover there);
// pressing and holding it there opens its own menu (Rename…, the address bar).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { create } from "zustand";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { EDGE_PX, peekTimer, SLIDE_MS } from "@/components/common/peek";
import { bridge } from "@/core/config";
import { shortcutHint } from "@/core/shortcuts";
import { useLongPress } from "@/hooks/useLongPress";
import { usePhone } from "@/hooks/usePhone";
import { useUi, type SidebarMode } from "@/stores/ui";

/** Conversations' title bar, or websites'. */
export type TitleBarKind = "conversation" | "site";

type Ui = ReturnType<typeof useUi.getState>;
export const titleBarMode = (s: Ui, kind: TitleBarKind): SidebarMode => (kind === "site" ? s.siteTitleBar : s.titleBar);

export function setTitleBarMode(kind: TitleBarKind, mode: SidebarMode): void {
  const ui = useUi.getState();
  if (kind === "site") ui.setSiteTitleBar(mode);
  else ui.setTitleBar(mode);
}

/** Showing while undocked (websites under it step aside for their snapshots, see page-cover). */
export const useTitlePeek = create<{ open: boolean }>(() => ({ open: false }));

/** Docking the bar or not, after `own` (the conversation's items, e.g. Rename…). */
function menuItems(own: MenuItem[], kind: TitleBarKind): MenuItem[] {
  const docked = titleBarMode(useUi.getState(), kind) === "docked";
  return [
    ...own,
    {
      label: docked ? "Hide the title bar (point at the top to see it)" : "Keep the title bar shown",
      hint: shortcutHint("toggle-title-bar"),
      divider: own.length > 0,
      onSelect: () => setTitleBarMode(kind, docked ? "undocked" : "docked"),
    },
  ];
}

/** `items`: the conversation's (or website's) own, read when the menu opens, then docking the bar. */
export function TitleBarFrame({ children, items, kind = "conversation" }: { children: ReactNode; items?: () => MenuItem[]; kind?: TitleBarKind }) {
  const mode = useUi((s) => titleBarMode(s, kind));
  const phone = usePhone();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // A phone: press and hold the bar (iOS sends no right-click; Android's comes after the hold).
  const press = useLongPress((el) => setAnchor(el.getBoundingClientRect()));
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!phone) setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  // A phone keeps its title bars: only the conversation's (or website's) own items.
  const list = anchor ? (phone ? (items?.() ?? []) : menuItems(items?.() ?? [], kind)) : [];
  const menu = anchor && list.length > 0 && <Menu anchor={anchor} items={list} onClose={() => setAnchor(null)} width={340} />;
  if (phone || mode === "docked") {
    return (
      <div className="shrink-0" data-title-bar="docked" data-title-kind={kind} onContextMenu={onContextMenu} {...(phone ? press : {})}>
        {children}
        {menu}
      </div>
    );
  }
  return (
    <Undocked kind={kind} onContextMenu={onContextMenu}>
      {children}
      {menu}
    </Undocked>
  );
}

/** Its menu, or what's opened from it (members, details, renaming), is up. */
const busy = () => Boolean(document.querySelector("[role='menu'], [role='dialog']"));

/**
 * Over a website (a native page, which takes the mouse): tells the main process
 * where the page's top edge is, so it can say when the cursor gets there.
 */
function useTopEdgeZone(frame: RefObject<HTMLDivElement | null>, on: boolean): void {
  useEffect(() => {
    const el = frame.current;
    const pages = bridge.pages;
    if (!on || !el || !pages) return;
    const send = () => {
      const r = el.getBoundingClientRect();
      pages.watchTop(r.width > 0 ? { x: r.left, y: r.top, width: r.width } : null);
    };
    send();
    // The column moves or resizes with the sidebar (docked, resized) and the window.
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", send);
      pages.watchTop(null);
    };
  }, [frame, on]);
}

function Undocked({ children, kind, onContextMenu }: { children: ReactNode; kind: TitleBarKind; onContextMenu: (e: React.MouseEvent) => void }) {
  const open = useTitlePeek((s) => s.open);
  const frame = useRef<HTMLDivElement>(null);
  // A website's page starts right at the top (no strip above it, which showed as a white bar).
  const overPage = kind === "site" && Boolean(bridge.pages);
  useTopEdgeZone(frame, overPage);
  useEffect(() => {
    const el = frame.current;
    const { show, hide, cancel } = peekTimer(
      () => !useTitlePeek.getState().open && useTitlePeek.setState({ open: true }),
      () => useTitlePeek.setState({ open: false }),
      busy,
    );
    // At the conversation's top edge: down it comes. Out of it, below or off to the side: back up at once.
    const onMove = (e: MouseEvent) => {
      const r = el?.getBoundingClientRect();
      if (!r) return;
      const inColumn = e.clientX >= r.left && e.clientX <= r.right;
      if (inColumn && e.clientY <= r.top + EDGE_PX) return show();
      if (!useTitlePeek.getState().open) return;
      const below = r.top + ((el?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 72);
      if (e.clientY > below || !inColumn) hide();
      else cancel();
    };
    document.addEventListener("mousemove", onMove);
    // Over a website the page has the mouse: the main process says when the cursor is at its top.
    const offEdge = overPage ? bridge.pages?.onTopEdge(() => !busy() && show()) : undefined;
    return () => {
      cancel();
      document.removeEventListener("mousemove", onMove);
      offEdge?.();
      useTitlePeek.setState({ open: false });
    };
  }, [overPage]);
  // A conversation: a thin strip at the top (not a window drag area, which would get no mouse
  // events), the bar hanging from it. A website: no strip, the bar hangs over the page.
  return (
    <div ref={frame} className={`no-drag relative z-30 shrink-0 ${overPage ? "h-0" : "h-[8px]"}`} data-title-bar="undocked" data-title-kind={kind} onContextMenu={onContextMenu}>
      <div
        data-open={open ? "" : undefined}
        style={{ transitionDuration: `${SLIDE_MS}ms` }}
        className={`absolute inset-x-0 top-0 shadow-[0_12px_30px_-18px_rgba(25,20,45,0.45)] transition-[transform,opacity] ease-out ${
          open ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
