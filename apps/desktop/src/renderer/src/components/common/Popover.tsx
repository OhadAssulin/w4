import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "./dismiss";

interface Props {
  anchor: DOMRect;
  onClose: () => void;
  children: ReactNode;
  /** Preferred side; flips when there isn't room. */
  side?: "above" | "below";
  align?: "start" | "end" | "center";
  label?: string;
  gap?: number;
  /** It's a menu: it also closes when the cursor goes ~1 cm away (dismiss.ts). */
  menu?: boolean;
}

/** A floating panel anchored to a rect. Closes on outside click, Escape and the window losing focus. */
export function Popover({ anchor, onClose, children, side = "above", align = "center", label, gap = 6, menu = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const above = anchor.top - gap - h;
    const below = anchor.bottom + gap;
    const fitsAbove = above >= 8;
    const fitsBelow = below + h <= window.innerHeight - 8;
    const top = side === "above" ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
    const raw = align === "start" ? anchor.left : align === "end" ? anchor.right - w : anchor.left + anchor.width / 2 - w / 2;
    setPos({ left: Math.max(8, Math.min(raw, window.innerWidth - w - 8)), top: Math.max(8, top) });
  }, [anchor, side, align, gap]);
  useDismiss(ref, onClose, { anchor, away: menu, press: "pointerdown" });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={`fixed z-[60] ${pos ? "animate-pop" : "invisible"}`}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
    >
      {children}
    </div>,
    document.body,
  );
}
