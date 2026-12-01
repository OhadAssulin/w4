import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "cta" | "secondary" | "ghost" | "danger" | "soft" | "dark";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-strong disabled:bg-[#b8a9c9]",
  cta: "bg-cta text-white shadow-[0_6px_16px_-8px_rgba(232,130,111,0.9)] hover:bg-cta-hover disabled:opacity-60",
  secondary: "border border-line bg-surface text-ink hover:border-lavender-card-line hover:bg-lavender-card disabled:opacity-50",
  ghost: "text-ink-2 hover:bg-black/[0.04] disabled:opacity-50",
  danger: "bg-danger text-white hover:brightness-95 disabled:opacity-60",
  soft: "bg-lavender text-accent-strong hover:bg-lavender-row disabled:opacity-50",
  dark: "bg-dark text-white hover:bg-black disabled:opacity-60",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-[7px]",
  md: "h-10 px-4 text-[14px] gap-2 rounded-[8px]",
  lg: "h-12 px-5 text-[15px] gap-2.5 rounded-[10px]",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  trailing?: ReactNode;
  loading?: boolean;
}

export function Button({ variant = "secondary", size = "md", icon, trailing, loading, children, className = "", disabled, ...rest }: Props) {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center font-medium transition-colors duration-150 select-none ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
      {trailing}
    </button>
  );
}

export function IconButton({
  label,
  children,
  active,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-muted transition-colors hover:bg-black/[0.045] hover:text-ink ${
        active ? "bg-black/[0.05] text-ink" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
