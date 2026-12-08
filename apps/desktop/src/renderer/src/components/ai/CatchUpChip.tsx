// "140 new messages · Catch me up · Not now", pinned under the conversation's header when you open it with
// many new messages (Settings → AI: 30, 50 or 100). Nothing is sent until you tap it.

import { Sparkles } from "lucide-react";
import { catchUp } from "@/core/ai/conversation";
import { dismissCatchUp, useReadMarkers } from "@/core/ai/read-marker";
import { useAi } from "@/core/ai/store";

export function CatchUpChip({ roomId }: { roomId: string }) {
  const visit = useReadMarkers((s) => s.byRoom[roomId]);
  const can = useAi((s) => s.can("catch-up"));
  const threshold = useAi((s) => s.state?.prefs.catchUpAt ?? 30);
  if (!can || !visit || visit.dismissed || visit.newCount === null || visit.newCount < threshold) return null;
  return (
    <div className="flex shrink-0 justify-center px-4 pt-2.5" data-catch-up="">
      <div role="status" className="animate-fade-up flex items-center gap-1 rounded-full border border-lavender-card-line bg-lavender py-1 pr-1 pl-3.5 text-[13px] text-ink-2 shadow-[0_6px_16px_-10px_rgba(37,25,52,0.4)]">
        <Sparkles size={14} className="text-accent" aria-hidden="true" />
        <span className="ml-1">{visit.newCount.toLocaleString()} new messages</span>
        <span className="text-faint">·</span>
        <button type="button" onClick={() => catchUp(roomId)} className="rounded-full px-2.5 py-1 font-medium text-accent-strong hover:bg-lavender-row">
          Catch me up
        </button>
        <button type="button" onClick={() => dismissCatchUp(roomId)} className="rounded-full px-2.5 py-1 text-muted hover:bg-lavender-row">
          Not now
        </button>
      </div>
    </div>
  );
}
