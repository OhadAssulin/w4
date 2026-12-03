export function AgentBadge({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-[5px] bg-lavender-tile font-normal text-muted ${
        small ? "px-1.5 py-px text-[10px]" : "px-1.5 py-[1px] text-[13px] leading-[18px]"
      }`}
    >
      Agent
    </span>
  );
}

export function TagOutline({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-[4px] border border-chip-line px-1.5 py-px text-[10px] text-accent-icon">
      {children}
    </span>
  );
}
