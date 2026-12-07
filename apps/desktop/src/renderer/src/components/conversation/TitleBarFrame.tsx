// A conversation's or a website's title bar, docked or undocked (like the sidebar,
// on this device: one choice for every conversation, another for every website).
// Undocked it's hidden and the conversation or page gets the room; move the cursor
// to the top and it slides down over it; the moment the cursor leaves it, it slides
// back up. Right-click it, or press your shortcut (⇧⌘B), to choose. Phones keep it (no hover there).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { EDGE_PX, peekTimer, SLIDE_MS } from "@/components/common/peek";
import { shortcutHint } from "@/core/shortcuts";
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
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
  };
  const menu = anchor && <Menu anchor={anchor} items={menuItems(items?.() ?? [], kind)} onClose={() => setAnchor(null)} width={340} />;
  if (phone || mode === "docked") {
    return (
      <div className="shrink-0" data-title-bar="docked" data-title-kind={kind} onContextMenu={onContextMenu}>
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

function Undocked({ children, kind, onContextMenu }: { children: ReactNode; kind: TitleBarKind; onContextMenu: (e: React.MouseEvent) => void }) {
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
    <div ref={frame} className="no-drag relative z-30 h-[8px] shrink-0" data-title-bar="undocked" data-title-kind={kind} onContextMenu={onContextMenu}>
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
