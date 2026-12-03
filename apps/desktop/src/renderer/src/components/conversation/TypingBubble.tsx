import { LoaderCircle } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Avatar } from "@/components/common/Avatar";
import { activityOf, useAgentActivity } from "@/core/matrix/agent-activity";
import type { MemberSummary, RoomSummary } from "@/core/types";
import { useTheme } from "@/core/theme";
import { useNow } from "@/hooks/useNow";
import { SenderName } from "./SenderName";

function Dots() {
  return (
    <span className="flex h-[18px] items-center gap-[3px] px-0.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot h-[6px] w-[6px] rounded-full bg-faint" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  );
}

/** One person or agent who's typing — for agents, what they're doing right now. */
function Typer({ member, label, detail, group }: { member: MemberSummary; label: string | null; detail?: string; group: boolean }) {
  const { modern } = useTheme();
  return (
    <div className={`flex items-end gap-2.5 pr-[16px] ${modern ? "mt-3" : "mt-[18px]"}`} data-typing={member.userId}>
      {!modern && <Avatar userId={member.userId} name={member.name} url={member.avatarUrl} size={24} isAgent={member.isAgent} />}
      <div className="min-w-0">
        {modern ? (
          group && <SenderName userId={member.userId} name={member.name} isAgent={member.isAgent} />
        ) : (
          <p className="mb-1 text-[12px] font-medium text-muted">{member.name}</p>
        )}
        <div
          className={`inline-flex max-w-full items-center gap-2 border px-3 py-2 text-[14px] text-ink-2 ${
            modern ? "rounded-[18px] border-bubble-in-line bg-bubble-in" : "rounded-[14px] rounded-bl-[5px] border-line bg-surface"
          }`}
        >
          {label ? (
            <>
              <LoaderCircle size={14} className="shrink-0 animate-spin text-accent" />
              <span className="font-medium" data-activity={label}>
                {label}
              </span>
              {detail && <span className="min-w-0 truncate text-muted">· {detail}</span>}
            </>
          ) : (
            <Dots />
          )}
        </div>
      </div>
    </div>
  );
}

/** Typing indicators inside the conversation, where the next message will appear. */
export function TypingBubble({ room, group }: { room: RoomSummary; group: boolean }) {
  useNow(5_000); // drop stale activity
  const activity = useAgentActivity(useShallow((s) => s.byRoom[room.roomId] ?? {}));
  const state = { byRoom: { [room.roomId]: activity } };
  // Agents may report activity without a typing notification (e.g. over MCP).
  const working = room.members.filter((m) => m.isAgent && !room.typingMembers.some((t) => t.userId === m.userId) && activityOf(state, room.roomId, m.userId));
  const typers = [...room.typingMembers, ...working];
  if (!typers.length) return null;
  return (
    <div aria-live="polite" aria-label="Typing">
      {typers.map((m) => {
        const a = m.isAgent ? activityOf(state, room.roomId, m.userId) : null;
        return <Typer key={m.userId} member={m} label={a?.label ?? null} detail={a?.detail} group={group} />;
      })}
    </div>
  );
}
