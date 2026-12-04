// Invites from friends join automatically, like a messenger, and so do invites
// from agents you added (an agent bringing you into a conversation it started
// for you). Others wait in "Invites".
import { agentIdFromMxid } from "@w4/events";
import type { MatrixClient, Room } from "matrix-js-sdk";
import { useAgents } from "@/stores/agents";
import { useSocial } from "@/stores/social";

const attempted = new Set<string>();

function inviterOf(room: Room, me: string): string | null {
  return room.getMember(me)?.events.member?.getSender() ?? null;
}

export function autoJoinFriendInvites(client: MatrixClient): void {
  const friends = new Set(useSocial.getState().friends.map((f) => f.profile.userId));
  const installs = useAgents.getState().installs;
  const trusted = (inviter: string) => friends.has(inviter) || Boolean(installs[agentIdFromMxid(inviter) ?? ""]);
  const me = client.getSafeUserId();
  for (const room of client.getRooms()) {
    if (room.getMyMembership() !== "invite" || attempted.has(room.roomId)) continue;
    const inviter = inviterOf(room, me);
    if (!inviter || !trusted(inviter)) continue;
    attempted.add(room.roomId);
    void client.joinRoom(room.roomId).catch(() => attempted.delete(room.roomId));
  }
}

export function watchFriendInvites(client: MatrixClient): () => void {
  const offFriends = useSocial.subscribe((s, p) => {
    if (s.friends !== p.friends) autoJoinFriendInvites(client);
  });
  const offAgents = useAgents.subscribe((s, p) => {
    if (s.installs !== p.installs) autoJoinFriendInvites(client);
  });
  return () => {
    offFriends();
    offAgents();
  };
}
