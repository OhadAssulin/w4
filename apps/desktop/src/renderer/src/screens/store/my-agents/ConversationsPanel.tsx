import type { AgentRecord } from "@w4/events";
import { Eye, MessagesSquare, Send } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/common/Button";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { agentRooms, counterparts, startedForMe } from "@/core/perspective";
import { openPerspective } from "@/screens/perspective/actions";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { Panel } from "./Panel";
import { useMyNameFor } from "@/core/agents";
import { useBrand } from "@/core/brand";

/** Every conversation the agent is in that you can see, opening in "W4 as <agent>". */
export function ConversationsPanel({ agent }: { agent: AgentRecord }) {
  const name = useMyNameFor(agent);
  const { name: brand } = useBrand();
  const rooms = useRooms((s) => s.rooms);
  const me = { id: useSession((s) => s.userId), name: useSession((s) => s.displayName) || "You" };
  const list = useMemo(() => agentRooms(Object.values(rooms), agent.mxid), [rooms, agent.mxid]);
  return (
    <Panel
      title="Conversations"
      icon={<MessagesSquare size={16} />}
      hint={`What ${name} is part of, with you or for you.`}
      action={
        <Button size="sm" variant="secondary" icon={<Eye size={14} />} onClick={() => openPerspective(agent)}>
          Open {brand} as {name}
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="text-[13px] text-muted">No conversations yet. Start one, or let {name} reach out for you.</p>
      ) : (
        <ul className="-mx-2">
          {list.slice(0, 8).map((r) => (
            <li key={r.roomId}>
              <button type="button" onClick={() => openPerspective(agent, r.roomId)} className="flex w-full items-center gap-3 rounded-[9px] px-2 py-2 text-left hover:bg-hover">
                <RoomAvatar room={r} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-medium text-ink">{r.name}</span>
                    {startedForMe(r, agent.mxid, me.id) && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-lavender px-1.5 py-px text-[11px] text-accent-strong">
                        <Send size={10} /> for you
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-[12px] text-muted">{counterparts(r, agent.mxid, me.name)} · {r.previewPlain || "No messages yet"}</span>
                </span>
                {r.unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{r.unread}</span>}
              </button>
            </li>
          ))}
          {list.length > 8 && <li className="px-2 pt-1 text-[12px] text-muted">and {list.length - 8} more in {brand} as {name}</li>}
        </ul>
      )}
    </Panel>
  );
}
