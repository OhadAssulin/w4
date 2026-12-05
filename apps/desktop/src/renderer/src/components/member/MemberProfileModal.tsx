// Someone's profile, from a conversation: a person or an agent, at a glance.
// A person: the chats you're both in, and the agents they own there. An agent:
// its type, owner, gender (see AgentProfile).
import { MessageCircle, Pencil, UserRound } from "lucide-react";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { displayName } from "@/core/contacts";
import { agentRecord, isAgent } from "@/core/identity";
import { ensureDm } from "@/core/matrix/rooms-admin";
import { ownerOf, personaIn, sharedRooms } from "@/core/ownership";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentProfile } from "./AgentProfile";
import { ProfileSection, RoomList } from "./RoomList";

function PersonProfile({ userId }: { userId: string }) {
  const rooms = useRooms((s) => s.rooms);
  const shared = useMemo(() => sharedRooms(Object.values(rooms), userId), [rooms, userId]);
  // Agents they own in conversations you share.
  const theirAgents = useMemo(() => {
    const seen = new Map<string, { name: string; type: string; roomId: string }>();
    for (const r of shared)
      for (const m of r.members)
        if (m.isAgent && ownerOf(r, m.userId, null) === userId && !seen.has(m.userId))
          seen.set(m.userId, { name: personaIn(r, m.userId).name ?? m.name, type: agentRecord(m.userId)?.name ?? "Agent", roomId: r.roomId });
    return [...seen.values()];
  }, [shared, userId]);
  const message = async () => {
    useUi.getState().set({ modal: null });
    const { roomId } = await ensureDm(userId);
    useUi.getState().go({ type: "room", roomId });
  };
  return (
    <div>
      <p className="text-[13px] text-muted">{userId}</p>
      <ProfileSection title="Chats you're both in">
        <RoomList rooms={shared} empty="No conversations together yet." />
      </ProfileSection>
      {theirAgents.length > 0 && (
        <ProfileSection title="Their agents here">
          <ul className="space-y-1 text-[14px] text-ink">
            {theirAgents.map((a) => (
              <li key={a.name + a.roomId}>
                {a.name} <span className="text-[12px] text-muted">· {a.type}</span>
              </li>
            ))}
          </ul>
        </ProfileSection>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={<MessageCircle size={14} />} onClick={() => void message()}>
          Message
        </Button>
        <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => useUi.getState().set({ modal: { type: "personalize", userId } })}>
          Your name and picture for them
        </Button>
      </div>
    </div>
  );
}

/** Your own row in a members list: your profile as others see it, and where to change it. */
function SelfProfile({ userId }: { userId: string }) {
  const edit = () => {
    useUi.getState().set({ modal: null });
    useUi.getState().go({ type: "settings", tab: "profile" });
  };
  return (
    <div>
      <p className="text-[13px] text-muted">{userId}</p>
      <p className="mt-3 text-[14px] text-ink-2">This is how others in the conversation see you.</p>
      <div className="mt-5">
        <Button size="sm" variant="secondary" icon={<UserRound size={14} />} onClick={edit}>
          Edit your profile
        </Button>
      </div>
    </div>
  );
}

export function MemberProfileModal({ userId, roomId, onClose }: { userId: string; roomId?: string; onClose: () => void }) {
  const room = useRooms((s) => (roomId ? s.rooms[roomId] : undefined));
  const me = useSession((s) => s.userId);
  const mine = useSession(useShallow((s) => ({ name: s.displayName, avatar: s.avatarUrl })));
  const self = userId === me;
  const agent = isAgent(userId);
  const member = room?.members.find((m) => m.userId === userId);
  const name = (self ? mine.name : member?.name) || displayName(userId, agentRecord(userId)?.name ?? userId);
  const avatar = self ? mine.avatar : member?.avatarUrl;
  return (
    <Modal label={`${name}'s profile`} onClose={onClose} width={440}>
      <div className="px-6 pt-6 pb-6">
        <div className="flex items-center gap-4">
          <Avatar userId={userId} name={name} url={avatar} size={64} isAgent={agent} roomId={roomId} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[21px] font-semibold tracking-[-0.02em] text-ink">{self ? `${name} (you)` : name}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">{agent ? <AgentBadge /> : "Person"}</p>
          </div>
        </div>
        <div className="mt-4">{self ? <SelfProfile userId={userId} /> : agent ? <AgentProfile agent={userId} room={room} /> : <PersonProfile userId={userId} />}</div>
      </div>
    </Modal>
  );
}
