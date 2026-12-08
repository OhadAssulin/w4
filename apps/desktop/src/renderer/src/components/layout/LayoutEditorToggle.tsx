// In the members list: who can change the room's layout. Whoever manages the
// room (its creator) turns it on or off for each person and agent; everyone
// else sees a mark beside those who can.
import { LayoutDashboard } from "lucide-react";
import { useState } from "react";
import { setLayoutEditor } from "@/core/layout/actions";
import type { RoomSummary } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

export function LayoutEditorToggle({ room, userId, name }: { room: RoomSummary; userId: string; name: string }) {
  const me = useSession((s) => s.userId);
  const [busy, setBusy] = useState(false);
  const editor = room.layoutEditors.includes(userId);
  const mine = userId === me;
  // Those who manage the room can always edit it; their own mark isn't a switch.
  if (!room.canGrantLayout || mine) {
    return editor ? (
      <span title={mine ? "You can edit the layout" : `${name} can edit the layout`} aria-label={mine ? "You can edit the layout" : `${name} can edit the layout`} className="flex h-7 w-7 items-center justify-center text-accent-icon">
        <LayoutDashboard size={13} />
      </span>
    ) : null;
  }
  const toggle = async () => {
    setBusy(true);
    try {
      await setLayoutEditor(room.roomId, userId, !editor);
      useUi.getState().toast(editor ? `${name} can't change the layout anymore` : `${name} can change the layout now`, "success");
    } catch {
      useUi.getState().toast("Couldn't change that. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      aria-pressed={editor}
      aria-label={`${name} can edit the layout`}
      title={editor ? `${name} can edit the layout (click to take it back)` : `Let ${name} edit the layout`}
      disabled={busy}
      onClick={() => void toggle()}
      className={`flex h-7 w-7 items-center justify-center rounded-[6px] transition-colors ${editor ? "bg-lavender-card text-accent-icon" : "text-faint opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 hover:bg-surface hover:text-ink focus:opacity-100"}`}
    >
      <LayoutDashboard size={13} />
    </button>
  );
}
