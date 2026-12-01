import type { Suggestion } from "@w4/events";
import { ArrowUpRight } from "lucide-react";

export function SuggestionChips({ suggestions, onPick }: { suggestions: Suggestion[]; onPick: (s: Suggestion) => void }) {
  if (suggestions.length === 0) return null;
  return (
    <div className="mb-[10px] flex flex-wrap gap-[6px]" aria-label="Suggested replies">
      {suggestions.map((s) => (
        <button
          key={s.label}
          type="button"
          onClick={() => onPick(s)}
          className="animate-fade-up flex h-8 items-center gap-1.5 rounded-[6px] border border-chip-line bg-surface px-[9px] text-[13px] text-chip-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card"
        >
          {s.label}
          <ArrowUpRight size={13} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}
