// A conversation's title bar, docked or undocked (like the sidebar, on this
// device). Undocked it's hidden and the conversation gets the room; move the
// cursor to the top of the conversation and it slides down over it; the moment
// the cursor leaves it, it slides back up. Right-click it to choose. Phones keep it (no hover there).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { EDGE_PX, peekTimer, SLIDE_MS } from "@/components/common/peek";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";

/** Showing while undocked (websites under it step aside for their snapshots, see page-cover). */
export const useTitlePeek = create<{ open: boolean }>(() => ({ open: false }));

/** Docking the bar or not, after `own` (the conversation's items, e.g. Rename…). */
function menuItems(own: MenuItem[]): MenuItem[] {
  const ui = useUi.getState();
  const docked = ui.titleBar === "docked";
  return [
    ...own,
    {
      label: docked ? "Hide the title bar (point at the top to see it)" : "Keep the title bar shown",
      divider: own.length > 0,
      onSelect: () => ui.setTitleBar(docked ? "undocked" : "docked"),
    },
  ];
}

/** `items`: the conversation's own (read when the menu opens), then docking the bar. */
export function TitleBarFrame({ children, items }: { children: ReactNode; items?: () => MenuItem[] }) {
  const mode = useUi((s) => s.titleBar);
  const phone = usePhone();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  const menu = anchor && <Menu anchor={anchor} items={menuItems(items?.() ?? [])} onClose={() => setAnchor(null)} width={300} />;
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
  useEffect(() => {
    const el = frame.current;
    const { show, hide, cancel } = peekTimer(
      () => !useTitlePeek.getState().open && useTitlePeek.setState({ open: true }),
      () => useTitlePeek.setState({ open: false }),
      // Its menu, or what's opened from it (members, details, renaming), keeps it out.
      () => Boolean(document.querySelector("[role='menu'], [role='dialog']")),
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
    return () => {
      cancel();
      document.removeEventListener("mousemove", onMove);
      useTitlePeek.setState({ open: false });
    };
  }, []);
  // A thin strip at the top (not a window drag area, which would get no mouse events), the bar hanging from it.
  return (
    <div ref={frame} className="no-drag relative z-30 h-[8px] shrink-0" data-title-bar="undocked" onContextMenu={onContextMenu}>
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
