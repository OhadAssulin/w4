import { Bot, UserPlus } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import type { RoomSummary } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

export function MembersPopover({ room, anchor, onClose }: { room: RoomSummary; anchor: DOMRect; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const me = useSession(useShallow((s) => ({ id: s.userId ?? "", name: s.displayName, avatar: s.avatarUrl })));
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const invite = (tab: "people" | "agents") => {
    onClose();
    useUi.getState().set({ modal: { type: "invite", roomId: room.roomId, tab } });
  };
  const people = room.members.filter((m) => !m.isAgent);
  const agents = room.members.filter((m) => m.isAgent);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="People in this conversation"
      className="animate-pop fixed z-50 w-[300px] rounded-[12px] border border-line bg-surface p-2 shadow-[0_18px_44px_-18px_rgba(37,25,52,0.35)]"
      style={{ left: anchor.left - 4, top: anchor.bottom + 6 }}
    >
      <p className="px-2 pt-1 pb-2 text-[12px] font-medium text-muted">{room.members.length + 1} in this conversation</p>
      <Row userId={me.id} name={`${me.name || "You"} (you)`} avatar={me.avatar} />
      {people.map((m) => (
        <Row key={m.userId} userId={m.userId} name={m.name} avatar={m.avatarUrl} note={m.membership === "invite" ? "Invited" : undefined} />
      ))}
      {agents.map((m) => (
        <Row key={m.userId} userId={m.userId} name={m.name} avatar={m.avatarUrl} agent note={m.membership === "invite" ? "Joining…" : undefined} />
      ))}
      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-line-soft pt-2">
        <button type="button" onClick={() => invite("people")} className="flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium text-accent-link hover:bg-lavender-card">
          <UserPlus size={15} /> Invite people
        </button>
        <button type="button" onClick={() => invite("agents")} className="flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium text-accent-link hover:bg-lavender-card">
          <Bot size={15} /> Add an agent
        </button>
      </div>
    </div>,
    document.body,
  );
}

function Row({ userId, name, avatar, agent, note }: { userId: string; name: string; avatar: string | null; agent?: boolean; note?: string }) {
  return (
    <div className="flex h-10 items-center gap-2.5 rounded-[8px] px-2">
      <Avatar userId={userId} name={name} url={avatar} size={26} isAgent={agent} />
      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{name}</span>
      {agent && <AgentBadge small />}
      {note && <span className="text-[12px] text-faint">{note}</span>}
    </div>
  );
}
