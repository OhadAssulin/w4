import { toggleReaction } from "@/core/matrix/messages";
import type { Reaction } from "@/core/types";

export function Reactions({ roomId, eventId, reactions, own }: { roomId: string; eventId: string; reactions: Reaction[]; own: boolean }) {
  if (reactions.length === 0) return null;
  return (
    <div className={`mt-1.5 flex flex-wrap gap-1.5 ${own ? "justify-end" : ""}`}>
      {reactions.map((r) => (
        <button
          key={r.key}
          type="button"
          title={r.senders.join(", ")}
          onClick={() => void toggleReaction(roomId, eventId, r.key, r.myEventId)}
          className={`flex h-6 items-center gap-1 rounded-full border px-2 text-[12px] transition-colors ${
            r.mine ? "border-lavender-card-line bg-lavender text-accent-strong" : "border-line bg-surface text-muted hover:border-lavender-card-line"
          }`}
        >
          <span className="text-[13px] leading-none">{r.key}</span>
          {r.count > 1 && <span className="font-medium">{r.count}</span>}
        </button>
      ))}
    </div>
  );
}
