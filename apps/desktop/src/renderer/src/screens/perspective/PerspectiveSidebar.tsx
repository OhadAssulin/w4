import type { AgentRecord } from "@w4/events";
import { Send, SlidersHorizontal } from "lucide-react";
import { useMemo } from "react";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { listTime } from "@/core/format";
import { agentRooms, counterparts, startedForMe } from "@/core/perspective";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { AgentTile } from "../store/AgentTile";
import { closePerspective, openPerspectiveRoom } from "./actions";
import { useMyNameFor } from "@/core/agents";
import { useBrand } from "@/core/brand";

/** The agent's conversations, as its own W4 would list them. */
export function PerspectiveSidebar({ agent, roomId, phone = false }: { agent: AgentRecord; roomId: string | null; phone?: boolean }) {
  const name = useMyNameFor(agent);
  const { name: brand } = useBrand();
  const rooms = useRooms((s) => s.rooms);
  const meId = useSession((s) => s.userId);
  const meName = useSession((s) => s.displayName) || "You";
  const list = useMemo(() => agentRooms(Object.values(rooms), agent.mxid), [rooms, agent.mxid]);
  return (
    <aside className={`flex min-h-0 flex-col bg-sidebar ${phone ? "flex-1" : "h-full w-[288px] shrink-0 border-r border-line"}`} aria-label={`${name}'s conversations`}>
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <AgentTile agent={agent} size={40} />
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-ink">{brand} as {name}</p>
          <p className="truncate text-[12px] text-muted">
            {list.length} conversation{list.length === 1 ? "" : "s"} you can see
          </p>
        </div>
      </div>
      <nav className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-muted">{name} isn't in any conversation with you yet.</p>}
        {list.map((r) => {
          const active = r.roomId === roomId;
          return (
            <button
              key={r.roomId}
              type="button"
              onClick={() => openPerspectiveRoom(r.roomId)}
              aria-current={active ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2.5 text-left transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
            >
              <RoomAvatar room={r} size={36} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[14px] font-medium text-ink">{r.name}</span>
                  {startedForMe(r, agent.mxid, meId) && <Send size={11} className="shrink-0 text-accent-icon" aria-label="Started for you" />}
                  <span className="ml-auto shrink-0 text-[11px] text-faint">{r.lastEvent ? listTime(r.lastTs) : ""}</span>
                </span>
                <span className="block truncate text-[12px] text-muted">{counterparts(r, agent.mxid, meName)}</span>
                <span className="block truncate text-[12px] text-faint">{r.previewPlain}</span>
              </span>
            </button>
          );
        })}
      </nav>
      <div className="border-t border-line px-3 py-3">
        <button type="button" onClick={closePerspective} className="flex h-9 w-full items-center gap-2 rounded-[8px] px-2 text-[13px] text-ink-2 hover:bg-hover">
          <SlidersHorizontal size={15} className="text-muted" />
          {name}'s settings & permissions
        </button>
      </div>
    </aside>
  );
}
