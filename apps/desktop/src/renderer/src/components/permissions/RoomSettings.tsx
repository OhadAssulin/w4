import { W4 } from "@w4/events";
import { LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { NamedIcon, ROOM_ICON_CHOICES } from "@/components/common/Icon";
import { canSetState, leave, renameRoom, setRoomMeta } from "@/core/matrix/rooms-admin";
import { isOneToOne } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";

export function RoomSettings({ room }: { room: RoomSummary }) {
  const [name, setName] = useState(room.name);
  const toast = useUi((s) => s.toast);
  useEffect(() => setName(room.name), [room.name]);
  const direct = isOneToOne(room.kind);
  const canRename = !direct && canSetState(room.roomId, "m.room.name");
  const canIcon = canSetState(room.roomId, W4.ROOM);
  const saveName = () => {
    if (name.trim() && name.trim() !== room.name) void renameRoom(room.roomId, name.trim()).catch(() => toast("Couldn't rename", "error"));
  };
  return (
    <section className="mt-6">
      <h3 className="mb-2.5 text-[13px] font-semibold text-ink-2">Conversation</h3>
      {canRename && (
        <input
          value={name}
          aria-label="Conversation name"
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-10 w-full rounded-[8px] border border-line px-3 text-[14px] text-ink outline-none focus:border-lavender-card-line focus:shadow-[var(--w4-focus)]"
        />
      )}
      {canIcon && (
        <div className="mt-2.5 grid grid-cols-8 gap-1">
          {ROOM_ICON_CHOICES.map((icon) => (
            <button
              key={icon}
              type="button"
              aria-label={`Icon ${icon}`}
              onClick={() => void setRoomMeta(room.roomId, { ...(room.meta ?? {}), kind: room.kind, icon }).catch(() => toast("Couldn't change the icon", "error"))}
              className={`flex h-9 items-center justify-center rounded-[7px] ${room.icon === icon ? "bg-lavender-row text-accent-strong" : "text-accent-icon hover:bg-lavender-card"}`}
            >
              <NamedIcon name={icon} size={17} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          if (!confirm(`Leave “${room.name}”?`)) return;
          useUi.getState().go({ type: "home" });
          useUi.getState().set({ permissionsOpen: false });
          void leave(room.roomId);
        }}
        className="mt-5 flex items-center gap-2 text-[13px] text-danger hover:underline"
      >
        <LogOut size={14} /> Leave conversation
      </button>
    </section>
  );
}
