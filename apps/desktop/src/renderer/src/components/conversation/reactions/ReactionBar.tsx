import { Plus } from "lucide-react";
import { QUICK_REACTIONS } from "./emoji-data";

interface Props {
  mine: string | null;
  onPick: (key: string) => void;
  onMore: () => void;
}

/** WhatsApp's quick bar: six reactions and "+" for any emoji. */
export function ReactionBar({ mine, onPick, onMore }: Props) {
  return (
    <div
      role="toolbar"
      aria-label="React"
      className="flex items-center gap-0.5 rounded-full border border-line bg-surface p-1 shadow-[0_10px_30px_-12px_rgba(18,26,36,0.35)]"
    >
      {QUICK_REACTIONS.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={`React ${key}`}
          aria-pressed={mine === key}
          onClick={() => onPick(key)}
          className={`flex h-9 w-9 items-center justify-center rounded-full text-[22px] leading-none transition-transform duration-100 hover:scale-[1.18] active:scale-95 ${
            mine === key ? "bg-accent/15" : ""
          }`}
        >
          {key}
        </button>
      ))}
      <button
        type="button"
        aria-label="More reactions"
        onClick={onMore}
        className="ml-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-hover text-muted hover:text-ink"
      >
        <Plus size={18} strokeWidth={2.2} />
      </button>
    </div>
  );
}
