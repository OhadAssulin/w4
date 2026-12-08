import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePhone } from "@/hooks/usePhone";
import { useDismiss } from "./dismiss";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  checked?: boolean;
  divider?: boolean;
  /** Its keyboard shortcut, shown on the right ("⌘N"). */
  hint?: string;
}

interface Props {
  anchor: DOMRect;
  items: MenuItem[];
  onClose: () => void;
  align?: "start" | "end";
  width?: number;
}

/** A small anchored menu with keyboard navigation. */
export function Menu({ anchor, items, onClose, align = "start", width: asked = 220 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  // A finger's larger text needs a wider menu ("Move to Community").
  const width = phone ? Math.max(asked, 270) : asked;
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 4 });
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    const left = align === "end" ? anchor.right - width : anchor.left;
    const top = anchor.bottom + 4 + h > window.innerHeight - 8 ? anchor.top - h - 4 : anchor.bottom + 4;
    setPos({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top: Math.max(8, top) });
  }, [anchor, align, width]);
  useEffect(() => ref.current?.focus(), []);
  // A click outside, the window losing focus, or the cursor ~1 cm away closes it (dismiss.ts).
  useDismiss(ref, onClose, { anchor, away: true, press: "mousedown" });
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key === "ArrowDown") setIndex((i) => (i + 1) % items.length);
    if (e.key === "ArrowUp") setIndex((i) => (i - 1 + items.length) % items.length);
    if (e.key === "Enter") {
      items[index]?.onSelect();
      onClose();
    }
    e.stopPropagation();
  };
  return createPortal(
    <div
      ref={ref}
      tabIndex={-1}
      role="menu"
      onKeyDown={onKey}
      className="animate-pop fixed z-[60] rounded-[10px] border border-line bg-surface p-1 shadow-[0_14px_36px_-14px_rgba(37,25,52,0.3)] outline-none"
      style={{ left: pos.left, top: pos.top, width, maxHeight: window.innerHeight - 16, overflowY: "auto" }}
    >
      {items.map((item, i) => (
        <div key={`${i}:${item.label}`}>
          {item.divider && <div className="my-1 h-px bg-line-soft" />}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setIndex(i)}
            onClick={() => {
              item.onSelect();
              onClose();
            }}
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 text-left ${phone ? "py-[11px] text-[16px]" : "py-[7px] text-[14px]"} ${
              i === index ? "bg-lavender-card" : ""
            } ${item.danger ? "text-danger" : "text-ink"}`}
          >
            {item.icon && <span className={item.danger ? "text-danger" : "text-muted"}>{item.icon}</span>}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {/* Keyboard shortcuts: none on a phone. */}
            {item.hint && !phone && <span className="ml-3 shrink-0 text-[12px] text-faint">{item.hint}</span>}
            {item.checked && <span className="text-accent">✓</span>}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
