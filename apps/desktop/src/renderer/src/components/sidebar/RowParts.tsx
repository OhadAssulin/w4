// The parts every sidebar row (a conversation, a website) draws the same way.
import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";

interface RowButtonProps {
  modern: boolean;
  active: boolean;
  /** From useRowMenu: no text selection or iOS callout under a long press. */
  phone: boolean;
  /** useRowMenu's handlers, spread on the button. */
  bind: object;
  onClick: () => void;
  onAuxClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  children: ReactNode;
}

/** The row's main button, with the bar on its left when it's the one you're on. */
export function RowButton({ modern, active, phone, bind, onClick, onAuxClick, title, children }: RowButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      onAuxClick={onAuxClick}
      {...bind}
      aria-current={active ? "page" : undefined}
      title={title}
      className={`relative flex w-full items-center overflow-hidden text-left transition-colors ${phone ? "select-none [-webkit-touch-callout:none]" : ""} ${
        modern ? "h-[64px] gap-3 rounded-[10px] pr-3 pl-[10px]" : "h-[58px] gap-[10px] rounded-[8px] pr-2.5 pl-[11px]"
      } ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      {active && <span className="absolute inset-y-0 left-0 w-[3px] bg-accent-bar" />}
      {children}
    </button>
  );
}

/** The row's two lines: its name, and under it `children` (bolder with `strong`). */
export function RowLines({ name, active, strong = false, children }: { name: string; active: boolean; strong?: boolean; children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block truncate text-[15px] leading-[20px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>{name}</span>
      <span className={`block truncate text-[13px] leading-[18px] ${strong ? "font-medium text-ink-2" : "text-muted"}`}>{children}</span>
    </span>
  );
}

/** The ⋯ button on a row: shown on hover, and kept while its menu is open (`shown`). */
export function RowOptionsButton({ name, shown, onOpen }: { name: string; shown: boolean; onOpen: (el: HTMLElement) => void }) {
  return (
    <button
      type="button"
      aria-label={`Options for ${name}`}
      title="Options"
      onClick={(e) => onOpen(e.currentTarget)}
      className={`absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink ${
        shown ? "flex" : "invisible group-hover:visible"
      }`}
    >
      <Ellipsis size={16} />
    </button>
  );
}
