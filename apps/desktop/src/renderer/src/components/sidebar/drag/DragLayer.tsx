// While you drag in the sidebar: what you're dragging, by the pointer (above a
// finger), and a line or box where it would land.
import { AppWindow, Folder, Globe, MessageCircle } from "lucide-react";
import { createPortal } from "react-dom";
import { useSidebarDrag } from "@/stores/sidebar-drag";

export function DragLayer() {
  const { item, label, touch, x, y, mark } = useSidebarDrag();
  if (!item) return null;
  const Icon = item.kind === "folder" ? Folder : item.kind === "site" ? Globe : item.kind === "app" ? AppWindow : MessageCircle;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[80]" aria-hidden="true">
      {mark?.kind === "line" && (
        <div className="fixed h-[2px] rounded-full bg-accent" style={{ left: mark.left, top: mark.top - 1, width: mark.width }}>
          <span className="absolute -top-[3px] -left-[4px] h-2 w-2 rounded-full border-2 border-accent bg-surface" />
        </div>
      )}
      {mark?.kind === "vline" && <div className="fixed w-[2px] rounded-full bg-accent" style={{ left: mark.left - 1, top: mark.top, height: mark.height }} />}
      {mark?.kind === "box" && (
        <div
          className="fixed rounded-[10px] border-2 border-accent bg-accent/8"
          style={{ left: mark.left, top: mark.top, width: mark.width, height: mark.height }}
        />
      )}
      <div
        data-drag-ghost
        className="fixed flex max-w-[240px] items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-2 text-[14px] font-medium text-ink shadow-[0_14px_36px_-12px_rgba(18,26,36,0.45)]"
        style={touch ? { left: x - 40, top: y - 64 } : { left: x + 14, top: y + 8 }}
      >
        <Icon size={15} className="shrink-0 text-accent-icon" />
        <span className="truncate">{label}</span>
      </div>
    </div>,
    document.body,
  );
}
