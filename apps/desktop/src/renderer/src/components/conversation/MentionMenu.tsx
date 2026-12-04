import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import type { MentionCandidate } from "@/core/mentions";

interface Props {
  candidates: MentionCandidate[];
  index: number;
  onPick: (c: MentionCandidate) => void;
  onHover: (i: number) => void;
}

export function MentionMenu({ candidates, index, onPick, onHover }: Props) {
  if (candidates.length === 0) return null;
  return (
    <div className="animate-pop absolute right-0 bottom-full left-0 mb-2 rounded-[10px] border border-line bg-surface p-1 shadow-[0_14px_36px_-14px_rgba(37,25,52,0.3)]" role="listbox" aria-label="Mention someone">
      {candidates.map((c, i) => (
        <button
          key={c.userId}
          type="button"
          role="option"
          aria-selected={i === index}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(c);
          }}
          onMouseEnter={() => onHover(i)}
          className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left ${i === index ? "bg-lavender-card" : ""}`}
        >
          <Avatar userId={c.userId} name={c.label ?? c.name} size={22} isAgent={c.isAgent} />
          <span className="text-[14px] text-ink">{c.label ?? c.name}</span>
          {c.label && <span className="text-[12px] text-muted">{c.name}</span>}
          {c.isAgent && <AgentBadge small />}
          <span className="ml-auto truncate text-[12px] text-faint">{c.userId.split(":")[0]}</span>
        </button>
      ))}
    </div>
  );
}
