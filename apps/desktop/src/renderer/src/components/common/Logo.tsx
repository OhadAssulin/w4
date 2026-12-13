// The brand's logo (docs/branding.md). The stock W4 mark: one monoline stroke (the W
// runs on into the 4's diagonal), round caps, coloured by the theme (navy on light
// themes, light blue on dark). A server's own logo is an image (a dark-theme variant
// if it has one); a brand without a logo shows its initials on an accent tile.
import { brandInitials, isDefaultBrand, type Branding } from "@w4/events";
import { useBrand } from "@/core/brand";
import { useTheme } from "@/core/theme";
import { useTooltip } from "./Tooltip";

function W4Mark({ size }: { size: number }) {
  return (
    <svg width={(size * 1100) / 770} height={size} viewBox="0 0 1100 770" aria-hidden="true">
      <g fill="none" stroke="var(--w4-logo-ring)" strokeWidth="104" strokeLinecap="round" strokeLinejoin="round">
        <path d="M80 140 L190 600 L366 300 L462 600 L832 125" />
        <path d="M848 255 V670" />
        <path d="M566 495 H1008" />
      </g>
    </svg>
  );
}

function Monogram({ name, size }: { name: string; size: number }) {
  const initials = brandInitials(name);
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center font-semibold text-white"
      style={{ width: size, height: size, borderRadius: size * 0.28, background: "var(--w4-logo-ring)", fontSize: size * (initials.length > 1 ? 0.4 : 0.5) }}
    >
      {initials}
    </span>
  );
}

const imageFor = (b: Branding, dark: boolean) => (dark ? (b.logoDark ?? b.logo) : b.logo);

export function LogoMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  const b = useBrand();
  const { id } = useTheme();
  const image = imageFor(b, id === "dark");
  return (
    <span className={`inline-flex ${className}`}>
      {image ? (
        <img src={image} alt="" aria-hidden="true" draggable={false} style={{ height: size, width: "auto", maxWidth: size * 4 }} />
      ) : isDefaultBrand(b) ? (
        <W4Mark size={size} />
      ) : (
        <Monogram name={b.name} size={size} />
      )}
    </span>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  const { name, tagline } = useBrand();
  const { bind, tip } = useTooltip(tagline ?? name, "bottom", 150);
  // no-drag: it sits in the window's drag area (the sidebar's header), which gets no hover at all.
  return (
    <div className="no-drag flex items-center select-none" aria-label={name} role="img" data-tagline={tagline ?? ""} {...bind}>
      <LogoMark size={size} />
      {tip}
    </div>
  );
}
