import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/common/Avatar";
import { listTime } from "@/core/format";
import type { TimelineItem } from "@/core/types";
import { useUi } from "@/stores/ui";

/** Under a message with replies: "3 replies · 2:41 PM" and who replied. Opens the thread. */
export function ThreadChip({ roomId, item, align }: { roomId: string; item: TimelineItem; align: "start" | "end" }) {
  const open = useUi((s) => s.openThread[roomId] === item.id);
  const t = item.thread;
  if (!t) return null;
  return (
    <button
      type="button"
      onClick={() => useUi.getState().showThread(roomId, open ? null : item.id)}
      aria-label={`${t.count} ${t.count === 1 ? "reply" : "replies"} in a thread`}
      className={`group/thread mt-1.5 flex items-center gap-2 rounded-[8px] border px-2 py-1 text-[13px] transition-colors ${
        align === "end" ? "self-end" : "self-start"
      } ${open ? "border-accent/40 bg-lavender-card" : "border-transparent hover:border-line hover:bg-surface"}`}
    >
      <span className="flex -space-x-1.5">
        {t.participants.map((p) => (
          <span key={p.userId} className="rounded-full ring-2 ring-bg">
            <Avatar userId={p.userId} name={p.name} url={p.avatarUrl} size={20} isAgent={p.isAgent} />
          </span>
        ))}
      </span>
      <span className="font-semibold text-accent-link">
        {t.count} {t.count === 1 ? "reply" : "replies"}
      </span>
      <span className="text-muted">Last reply {listTime(t.lastTs)}</span>
      <ChevronRight size={14} className="text-faint opacity-0 transition-opacity group-hover/thread:opacity-100" />
    </button>
  );
}
