import { Bot, Pencil, ShieldCheck, UserPlus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { Avatar } from "@/components/common/Avatar";
import { ownerOf } from "@/core/ownership";
import { AgentBadge } from "@/components/common/Badge";
import type { RoomSummary } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { LayoutEditorToggle } from "@/components/layout/LayoutEditorToggle";
import { BackgroundPicker } from "./BackgroundPicker";
import { usePhone } from "@/hooks/usePhone";
import { useReadOnly } from "./read-only";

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
  const personalize = (userId: string) => {
    onClose();
    useUi.getState().set({ modal: { type: "personalize", userId } });
  };
  const profile = (userId: string) => {
    onClose();
    useUi.getState().set({ modal: { type: "member", userId, roomId: room.roomId } });
  };
  // The title bar's shield (Activity permissions and details) has no room on a phone: it's here.
  const phone = usePhone();
  const readOnly = useReadOnly();
  const permissions = () => {
    onClose();
    useUi.getState().set({ permissionsOpen: true });
  };
  const people = room.members.filter((m) => !m.isAgent);
  const agents = room.members.filter((m) => m.isAgent);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="People in this conversation"
      className="animate-pop fixed z-50 w-[300px] rounded-[12px] border border-line bg-surface p-2 shadow-[0_18px_44px_-18px_rgba(37,25,52,0.35)]"
      // Under the conversation's name, inside the window.
      style={{ left: Math.max(8, Math.min(anchor.left - 4, window.innerWidth - 308)), top: anchor.bottom + 6 }}
    >
      <p className="px-2 pt-1 pb-2 text-[12px] font-medium text-muted">{room.members.length + 1} in this conversation</p>
      <Row userId={me.id} name={`${me.name || "You"} (you)`} label="Your profile" avatar={me.avatar} onOpen={() => profile(me.id)} extra={<LayoutEditorToggle room={room} userId={me.id} name="You" />} />
      {people.map((m) => (
        <Row key={m.userId} userId={m.userId} name={m.name} realName={m.realName} avatar={m.avatarUrl} note={m.membership === "invite" ? "Invited" : undefined} onEdit={() => personalize(m.userId)} onOpen={() => profile(m.userId)} extra={<LayoutEditorToggle room={room} userId={m.userId} name={m.name} />} />
      ))}
      {agents.map((m) => (
        <Row
          key={m.userId}
          userId={m.userId}
          name={m.name}
          realName={m.realName}
          avatar={m.avatarUrl}
          agent
          roomId={room.roomId}
          note={m.membership === "invite" ? "Joining…" : ownerNote(room, m.userId, me.id)}
          onEdit={() => personalize(m.userId)}
          onOpen={() => profile(m.userId)}
          extra={<LayoutEditorToggle room={room} userId={m.userId} name={m.name} />}
        />
      ))}
      <div className="mt-2 border-t border-line-soft pt-2.5">
        <BackgroundPicker roomId={room.roomId} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-line-soft pt-2">
        <button type="button" onClick={() => invite("people")} className="flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium text-accent-link hover:bg-lavender-card">
          <UserPlus size={15} /> Invite people
        </button>
        <button type="button" onClick={() => invite("agents")} className="flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium text-accent-link hover:bg-lavender-card">
          <Bot size={15} /> Add an agent
        </button>
      </div>
      {phone && !readOnly && (
        <button type="button" onClick={permissions} className="mt-1.5 flex h-10 w-full items-center gap-2.5 rounded-[8px] border-t border-line-soft px-2 pt-1.5 text-[14px] text-ink hover:bg-hover">
          <ShieldCheck size={17} strokeWidth={1.6} className="text-muted" /> Permissions & details
        </button>
      )}
    </div>,
    document.body,
  );
}

/** "Yours" / "Maya's": whose agent it is here. */
function ownerNote(room: RoomSummary, agent: string, me: string): string | undefined {
  const owner = ownerOf(room, agent, me);
  if (!owner) return undefined;
  return owner === me ? "Yours" : `${room.members.find((m) => m.userId === owner)?.name ?? "Someone"}'s`;
}

/** A member: click (or right-click anywhere on the row) shows their profile in a popup. */
function Row(props: { userId: string; name: string; label?: string; realName?: string; avatar: string | null; agent?: boolean; note?: string; roomId?: string; onEdit?: () => void; onOpen?: () => void; extra?: ReactNode }) {
  const { userId, name, label, realName, avatar, agent, note, roomId, onEdit, onOpen, extra } = props;
  return (
    <div
      className="group flex h-10 items-center gap-2.5 rounded-[8px] px-2 hover:bg-hover"
      onContextMenu={(e) => {
        if (!onOpen) return;
        e.preventDefault();
        onOpen();
      }}
    >
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={label ?? `${name}'s profile`} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <Avatar userId={userId} name={name} url={avatar} size={26} isAgent={agent} roomId={roomId} />
        <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
          {name}
          {realName && <span className="ml-1.5 text-[12px] text-muted">{realName}</span>}
        </span>
      </button>
      {agent && <AgentBadge small />}
      {note && <span className="text-[12px] text-faint">{note}</span>}
      {extra}
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`Name and picture for ${name}`} title="Your name and picture for them" className="flex h-7 w-7 items-center justify-center rounded-[6px] text-muted opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 hover:bg-surface hover:text-ink focus:opacity-100">
          <Pencil size={13} />
        </button>
      )}
    </div>
  );
}
