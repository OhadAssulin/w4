import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { byRecency } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { useRooms } from "@/stores/rooms";

interface Props {
  /** Rooms to leave out (e.g. ones the agent is already in). */
  exclude?: (room: RoomSummary) => boolean;
  onPick: (room: RoomSummary) => void;
  busyRoomId?: string | null;
  selectedRoomId?: string | null;
  emptyText?: string;
}

/** Searchable list of joined conversations, sidebar style. */
export function RoomPicker({ exclude, onPick, busyRoomId, selectedRoomId, emptyText = "No conversations to choose from yet." }: Props) {
  const rooms = useRooms((s) => s.rooms);
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(rooms)
      .filter((r) => r.membership === "join" && !(exclude?.(r) ?? false))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.preview.toLowerCase().includes(q))
      .sort(byRecency);
  }, [rooms, query, exclude]);
  return (
    <div className="px-4 pb-3">
      <label className="flex h-10 items-center gap-2 rounded-[9px] border border-line bg-surface px-3 focus-within:border-lavender-card-line focus-within:shadow-[var(--w4-focus)]">
        <Search size={15} className="text-muted" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversations"
          aria-label="Search conversations"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
        />
      </label>
      <div className="scroll-thin mt-2 max-h-[340px] overflow-y-auto" role="listbox" aria-label="Conversations">
        {list.length === 0 && <p className="px-2 py-8 text-center text-[13px] text-muted">{query ? "No matches." : emptyText}</p>}
        {list.map((r) => (
          <button
            key={r.roomId}
            type="button"
            role="option"
            aria-selected={selectedRoomId === r.roomId}
            disabled={Boolean(busyRoomId)}
            onClick={() => onPick(r)}
            className={`flex h-[54px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left transition-colors disabled:opacity-60 ${
              selectedRoomId === r.roomId ? "bg-lavender-row" : "hover:bg-lavender-card"
            }`}
          >
            <NamedIcon name={r.icon} size={19} className="shrink-0 text-accent-icon" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] leading-[19px] font-semibold text-ink">{r.name}</span>
              <span className="block truncate text-[12px] leading-[17px] text-muted">{r.preview || "No messages yet"}</span>
            </span>
            {busyRoomId === r.roomId && <span className="text-[12px] text-faint">Adding…</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
