// While you edit a room's layout: what's going on, and Done (everyone sees it),
// Cancel, or back to just the conversation.
import type { RoomLayout } from "@w4/events";
import { LayoutDashboard } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { publishLayout, removeLayout } from "@/core/layout/actions";
import type { RoomSummary } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { stopEditing, useLayoutEdit } from "@/stores/layout-edit";
import { useUi } from "@/stores/ui";

export function EditBar({ room, layout }: { room: RoomSummary; layout: RoomLayout }) {
  const [busy, setBusy] = useState(false);
  const phone = usePhone();
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      stopEditing(room.roomId);
      useUi.getState().toast(ok, "success");
    } catch (err) {
      useUi.getState().toast((err as Error).message || "Couldn't save the layout. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-lavender-card-line bg-lavender-card px-4" role="toolbar" aria-label="Editing the layout">
      <LayoutDashboard size={16} className="shrink-0 text-accent-icon" />
      <p className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
        <b className="font-semibold text-ink">Editing the layout.</b>{" "}
        {phone ? "Add, change or reorder areas." : "Split areas and choose what each shows; everyone here sees it when you're done."}
      </p>
      {room.layout && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => removeLayout(room.roomId), "Back to just the conversation")}>
          Remove layout
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => stopEditing(room.roomId)}>
        Cancel
      </Button>
      <Button
        size="sm"
        variant="primary"
        loading={busy}
        onClick={() => {
          // Someone else changed it while you were editing: yours replaces theirs only if you say so.
          const base = useLayoutEdit.getState().bases[room.roomId] ?? -1;
          if ((room.layout?.rev ?? -1) !== base && !confirm("Someone changed this layout while you were editing it. Replace their version with yours?")) return;
          void run(() => publishLayout(room.roomId, { ...layout, rev: Math.max(layout.rev, (room.layout?.rev ?? 0) + 1) }), "Layout saved. Everyone here sees it now.");
        }}
      >
        Done
      </Button>
    </div>
  );
}
