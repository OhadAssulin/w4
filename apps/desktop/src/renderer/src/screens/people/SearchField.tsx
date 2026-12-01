import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";

/** Search input styled like TextField, with a leading magnifier. */
export function SearchField({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`flex h-11 items-center gap-2 rounded-[9px] border border-line bg-surface px-3 transition-shadow focus-within:border-lavender-card-line focus-within:shadow-[var(--w4-focus)] ${className}`}>
      <Search size={16} className="shrink-0 text-muted" />
      <input type="search" className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint" {...rest} />
    </label>
  );
}
