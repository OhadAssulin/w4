import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Button";

interface Props {
  title?: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  footer?: ReactNode;
  /** Top-aligned (command palette style) instead of centered. */
  top?: boolean;
  label?: string;
}

/** Open modals, oldest first: Escape closes only the top one (e.g. a cropper over a dialog). */
const stack: number[] = [];
let nextId = 1;

export function Modal({ title, subtitle, onClose, children, width = 520, footer, top, label }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Its place in the stack is taken once, when it opens.
  const idRef = useRef(0);
  useEffect(() => {
    const id = nextId++;
    idRef.current = id;
    stack.push(id);
    return () => void stack.splice(stack.indexOf(id), 1);
  }, []);
  useEffect(() => {
    const id = idRef.current;
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("input, textarea, button:not([data-close]), [tabindex='0']");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A lightbox, or another modal above this one, closes first.
      if (e.key === "Escape" && (document.querySelector("[data-lightbox]") || stack.at(-1) !== id)) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);
  // Rendered into <body>: a modal opened from inside another (e.g. the cropper) mustn't be clipped by it.
  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-scrim/25 backdrop-blur-[2px] ${top ? "items-start pt-[12vh]" : "items-center"}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === "string" ? title : undefined)}
        className="animate-pop flex max-h-[84vh] flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_24px_60px_-20px_rgba(37,25,52,0.35)]"
        style={{ width: `min(${width}px, calc(100vw - 48px))` }}
      >
        {title !== undefined && (
          <div className="flex items-start gap-3 px-6 pt-5 pb-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
              {subtitle && <p className="mt-1 text-[14px] leading-[20px] text-muted">{subtitle}</p>}
            </div>
            <IconButton label="Close" data-close onClick={onClose} className="-mr-2 -mt-1">
              <X size={17} />
            </IconButton>
          </div>
        )}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line-soft px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
