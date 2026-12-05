import { Send } from "lucide-react";
import { agentRecord } from "@/core/identity";
import type { RoomSummary } from "@/core/types";
import { useSession } from "@/stores/session";

/** Names in a conversation an agent started for someone: "Yael" and "Alex Rivera" (or "you"). */
export function useDelegationNames(room: RoomSummary): { agent: string; owner: string; mine: boolean } | null {
  const me = useSession((s) => s.userId);
  const d = room.delegation;
  if (!d) return null;
  const member = (id: string) => room.members.find((m) => m.userId === id)?.name;
  return {
    // Its name in this room (its owner's name for it), before what it is.
    agent: member(d.agent) ?? agentRecord(d.agent)?.name ?? "An agent",
    owner: d.onBehalfOf === me ? "you" : (member(d.onBehalfOf) ?? d.onBehalfOfName ?? "someone"),
    mine: d.onBehalfOf === me,
  };
}

/** Says, for everyone in the room, which agent started it and for whom. */
export function DelegationNotice({ room }: { room: RoomSummary }) {
  const names = useDelegationNames(room);
  if (!names) return null;
  const purpose = room.delegation?.purpose;
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line-soft bg-lavender-card px-[26px] py-2 text-[13px] text-ink-2">
      <Send size={14} className="shrink-0 text-accent-icon" />
      <span className="min-w-0 truncate">
        <b className="font-medium text-ink">{names.agent}</b> started this conversation for <b className="font-medium text-ink">{names.owner}</b>
        {purpose ? ` · ${purpose}` : ""}
        {names.mine ? `. ${names.agent} only contacts people you allowed under My agents.` : `. ${names.agent} is an agent; ${names.owner} is here too.`}
      </span>
    </div>
  );
}
