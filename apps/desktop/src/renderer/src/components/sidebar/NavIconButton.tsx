// A sidebar icon that opens a screen (People, the Agent Store): its name in the tooltip.
import type { ReactNode } from "react";

interface Props {
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function NavIconButton({ label, title, active, onClick, children }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`relative flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      {children}
    </button>
  );
}
