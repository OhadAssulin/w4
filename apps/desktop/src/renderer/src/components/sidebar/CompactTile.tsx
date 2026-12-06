// A narrow sidebar's tile (compact.ts): a conversation's picture or a website's
// icon, the bar beside it while it's open, its name in a tooltip.
import type { ReactNode } from "react";
import { useTooltip } from "@/components/common/Tooltip";

interface Props {
  active: boolean;
  /** Its accessible name. */
  label: string;
  tooltip: ReactNode;
  onClick: () => void;
  /** The row's menu and drag handlers (useRowMenu). */
  bind: object;
  /** For tests and the harness (the conversation's name). */
  name?: string;
  children: ReactNode;
}

export function CompactTile({ active, label, tooltip, onClick, bind, name, children }: Props) {
  const tip = useTooltip(tooltip);
  return (
    <button
      type="button"
      onClick={onClick}
      {...bind}
      {...tip.bind}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      data-name={name}
      className={`relative mx-auto flex h-[52px] w-[52px] items-center justify-center rounded-[12px] transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      {active && <span className="absolute inset-y-2 -left-[6px] w-[3px] rounded-full bg-accent-bar" />}
      {children}
      {tip.tip}
    </button>
  );
}
