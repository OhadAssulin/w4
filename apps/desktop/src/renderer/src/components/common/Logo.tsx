// The W4 mark: one monoline stroke (the W runs on into the 4's diagonal), round
// caps. Coloured by the theme (navy on light themes, light blue on dark).
import { useTooltip } from "./Tooltip";

export function LogoMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={(size * 1100) / 770} height={size} viewBox="0 0 1100 770" aria-hidden="true" className={className}>
      <g fill="none" stroke="var(--w4-logo-ring)" strokeWidth="104" strokeLinecap="round" strokeLinejoin="round">
        <path d="M80 140 L190 600 L366 300 L462 600 L832 125" />
        <path d="M848 255 V670" />
        <path d="M566 495 H1008" />
      </g>
    </svg>
  );
}

/** What W4 is for, on the logo's tooltip. */
export const TAGLINE = "Unfucking The Browsing Experience";

export function Logo({ size = 28 }: { size?: number }) {
  const { bind, tip } = useTooltip(TAGLINE, "bottom", 150);
  // no-drag: it sits in the window's drag area (the sidebar's header), which gets no hover at all.
  return (
    <div className="no-drag flex items-center select-none" aria-label="W4" role="img" data-tagline={TAGLINE} {...bind}>
      <LogoMark size={size} />
      {tip}
    </div>
  );
}
