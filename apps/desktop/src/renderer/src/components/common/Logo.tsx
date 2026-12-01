export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 40 32" aria-hidden="true">
      <ellipse cx="20" cy="16" rx="17" ry="10" transform="rotate(-24 20 16)" fill="none" stroke="#8a73a0" strokeWidth="2.2" />
      <circle cx="14.5" cy="15.5" r="4.6" fill="#b2808f" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2 select-none" aria-label="Web4">
      <LogoMark />
      <span className="text-[25px] font-bold tracking-[-0.045em] text-ink">Web4</span>
    </div>
  );
}
