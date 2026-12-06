// A conversation's title bar, docked or undocked (like the sidebar, on this
// device). Undocked it's hidden and the conversation gets the room; move the
// cursor to the top of the conversation and it slides down over it, move away
// and it tucks back. Right-click it to choose. Phones keep it (no hover there).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";

/** Showing while undocked (websites under it step aside for their snapshots, see page-cover). */
export const useTitlePeek = create<{ open: boolean }>(() => ({ open: false }));

/** Within this many px of the conversation's top, the title bar slides down. */
const EDGE_PX = 8;
const HIDE_DELAY_MS = 350;

export function titleBarItems(): MenuItem[] {
  const ui = useUi.getState();
  return ui.titleBar === "docked"
    ? [{ label: "Hide the title bar (point at the top to see it)", onSelect: () => ui.setTitleBar("undocked") }]
    : [{ label: "Keep the title bar shown", onSelect: () => ui.setTitleBar("docked") }];
}

/** `items`: the conversation's own first (e.g. Rename…), then docking the bar. */
export function TitleBarFrame({ children, items = [] }: { children: ReactNode; items?: MenuItem[] }) {
  const mode = useUi((s) => s.titleBar);
  const phone = usePhone();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  const menu = anchor && <Menu anchor={anchor} items={[...items, ...titleBarItems().map((i, n) => ({ ...i, divider: n === 0 && items.length > 0 }))]} onClose={() => setAnchor(null)} width={300} />;
  if (phone || mode === "docked") {
    return (
      <div className="shrink-0" data-title-bar="docked" onContextMenu={onContextMenu}>
        {children}
        {menu}
      </div>
    );
  }
  return (
    <Undocked onContextMenu={onContextMenu}>
      {children}
      {menu}
    </Undocked>
  );
}

function Undocked({ children, onContextMenu }: { children: ReactNode; onContextMenu: (e: React.MouseEvent) => void }) {
  const open = useTitlePeek((s) => s.open);
  const frame = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const el = frame.current;
    const show = () => {
      clearTimeout(timer.current);
      if (!useTitlePeek.getState().open) useTitlePeek.setState({ open: true });
    };
    const hideSoon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        // Its menu, or the members and details opened from it, keep it out.
        if (document.querySelector("[role='menu'], [role='dialog'][aria-label='People in this conversation']")) return hideSoon();
        useTitlePeek.setState({ open: false });
      }, HIDE_DELAY_MS);
    };
    // At the conversation's top edge: down it comes. Below the bar (or off to the side): back up.
    const onMove = (e: MouseEvent) => {
      const r = el?.getBoundingClientRect();
      if (!r) return;
      const inColumn = e.clientX >= r.left && e.clientX <= r.right;
      if (inColumn && e.clientY <= r.top + EDGE_PX) return show();
      const below = r.top + ((el?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 72) + 16;
      if (useTitlePeek.getState().open && (e.clientY > below || !inColumn)) hideSoon();
      else clearTimeout(timer.current);
    };
    document.addEventListener("mousemove", onMove);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("mousemove", onMove);
      useTitlePeek.setState({ open: false });
    };
  }, []);
  // A thin strip at the top (not a window drag area, which would get no mouse events), the bar hanging from it.
  return (
    <div ref={frame} className="no-drag relative z-30 h-[8px] shrink-0" data-title-bar="undocked" onContextMenu={onContextMenu}>
      <div
        data-open={open ? "" : undefined}
        className={`absolute inset-x-0 top-0 shadow-[0_12px_30px_-18px_rgba(25,20,45,0.45)] transition-[transform,opacity] duration-200 ease-out ${
          open ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
