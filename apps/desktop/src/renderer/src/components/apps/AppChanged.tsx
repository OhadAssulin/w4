// An app its agent changed in place: "Changed by Noa · 2 min ago · for Ben: Added
// a price filter", and Undo for anyone in the room (the agent puts back the
// previous version; the app stays where it is, with its state).
import { History, Undo2 } from "lucide-react";
import { create } from "zustand";
import type { MenuItem } from "@/components/common/Menu";
import { useReadOnly } from "@/components/conversation/read-only";
import { canUndo, changedDetail, changedLabel, undoPending } from "@/core/app-revisions";
import { requestUndo } from "@/core/matrix/app-undo";
import type { AppItem } from "@/core/types";
import { useNow } from "@/hooks/useNow";
import { useUi } from "@/stores/ui";

/** Undo asked for, by app: when, and the version it was asked on. */
const useUndoing = create<{ asked: Record<string, { at: number; n: number }> }>(() => ({ asked: {} }));

function undo(roomId: string, item: AppItem): void {
  const rev = item.revision;
  if (!canUndo(rev)) return;
  useUndoing.setState((s) => ({ asked: { ...s.asked, [item.id]: { at: Date.now(), n: rev.n } } }));
  requestUndo(roomId, item.id, item.senderId, rev.n).catch(() => {
    useUndoing.setState((s) => ({ asked: { ...s.asked, [item.id]: { at: 0, n: rev.n } } }));
    useUi.getState().toast("Couldn't reach the conversation. Check your connection.", "error");
  });
}

/** The side panel menu's Undo for a changed app (who changed it is on the bar over the app). */
export function changedMenuItems(roomId: string, item: AppItem): MenuItem[] {
  const rev = item.revision;
  if (!canUndo(rev)) return [];
  return [{ label: rev.note ? `Undo: ${rev.note}` : "Undo the change", icon: <Undo2 size={15} />, divider: true, onSelect: () => undo(roomId, item) }];
}

/** A slim line under the app's name, once its agent changed it. */
export function AppChangedBar({ roomId, item }: { roomId: string; item: AppItem }) {
  const rev = item.revision;
  const now = useNow(30_000);
  const readOnly = useReadOnly();
  const asked = useUndoing((s) => s.asked[item.id]);
  if (!rev) return null;
  const detail = changedDetail(rev);
  const pending = undoPending(asked, rev, now);
  return (
    <div data-app-changed={item.id} className="flex h-7 shrink-0 items-center gap-1.5 border-b border-line-soft bg-surface px-3.5 text-[12px] text-muted">
      <History size={12} className="shrink-0" />
      <span className="min-w-0 truncate" title={detail || undefined}>
        {changedLabel(rev, item.senderName, now)}
        {detail && <span className="text-faint"> · {detail}</span>}
      </span>
      {pending ? (
        <span className="ml-auto shrink-0 animate-pulse">{item.senderName} is putting back the previous version…</span>
      ) : (
        canUndo(rev) &&
        !readOnly && (
          <button type="button" onClick={() => undo(roomId, item)} className="ml-auto flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-accent hover:bg-hover">
            <Undo2 size={12} /> Undo
          </button>
        )
      )}
    </div>
  );
}
