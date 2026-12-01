import type { Suggestion } from "@w4/events";
import { ArrowUpRight } from "lucide-react";

export function SuggestionChips({ suggestions, onPick }: { suggestions: Suggestion[]; onPick: (s: Suggestion) => void }) {
  if (suggestions.length === 0) return null;
  return (
    <div className="no-scrollbar -mx-1 mb-[10px] flex gap-[6px] overflow-x-auto px-1" aria-label="Suggested replies">
      {suggestions.map((s) => (
        <button
          key={s.label}
          type="button"
          onClick={() => onPick(s)}
          className="animate-fade-up flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-chip-line bg-surface px-[9px] text-[13px] text-chip-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card"
        >
          {s.label}
          <ArrowUpRight size={13} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}
