// Invites that join on their own, like a messenger: from agents you added (an
// agent bringing you into a conversation it started for you), from your
// contacts, and from agents acting for one of your contacts. Who an agent acted
// for comes from W4 (the permission it needed to invite you), not from the room.
// Settings → Conversations can turn off contacts adding you to groups: then
// their group invites wait in "Invites" like anyone else's. A contact's direct
// chat always comes straight in.
import { agentIdFromMxid, isAgentMxid } from "@w4/events";
import { inviteDecision } from "../invite-decision";
import type { MatrixClient, Room } from "matrix-js-sdk";
import { api } from "../api";
import { usePrivacy } from "../privacy";
import { useAgents } from "@/stores/agents";
import { useSocial } from "@/stores/social";

const attempted = new Set<string>();
/** Invites that came while contacts couldn't add you: they stay for you to decide, even after you turn it back on. */
const held = new Set<string>();
/** W4's answers for agents' invites, by room, for a minute (several triggers fire per invite). */
const asked = new Map<string, { at: number; contact: boolean }>();
const ASK_TTL_MS = 60_000;

function inviteOf(room: Room, me: string): { inviter: string | null; direct: boolean } {
  const ev = room.getMember(me)?.events.member;
  return { inviter: ev?.getSender() ?? null, direct: Boolean(ev?.getContent()?.is_direct) };
}

async function contactBehind(roomId: string, inviter: string): Promise<boolean> {
  const cached = asked.get(roomId);
  if (cached && Date.now() - cached.at < ASK_TTL_MS) return cached.contact;
  const contact = await api.addedBy(inviter).then(
    (r) => r.contact,
    () => false,
  );
  asked.set(roomId, { at: Date.now(), contact });
  return contact;
}

function join(client: MatrixClient, roomId: string): void {
  attempted.add(roomId);
  void client.joinRoom(roomId).catch(() => attempted.delete(roomId));
}

export function autoJoinFriendInvites(client: MatrixClient): void {
  const friends = new Set(useSocial.getState().friends.map((f) => f.profile.userId));
  const installs = useAgents.getState().installs;
  const contactsAdd = usePrivacy.getState().prefs.contactsAddToGroups;
  const me = client.getSafeUserId();
  for (const room of client.getRooms()) {
    if (room.getMyMembership() !== "invite" || attempted.has(room.roomId) || held.has(room.roomId)) continue;
    const { inviter, direct } = inviteOf(room, me);
    if (!inviter) continue;
    const decision = inviteDecision({ inviter, direct, friend: friends.has(inviter), myAgent: Boolean(installs[agentIdFromMxid(inviter) ?? ""]), contactsAdd });
    if (!contactsAdd && decision === "wait" && (friends.has(inviter) || isAgentMxid(inviter))) held.add(room.roomId);
    if (decision === "join") join(client, room.roomId);
    else if (decision === "ask")
      void contactBehind(room.roomId, inviter).then((contact) => {
        // Still invited, and still allowed (the setting may have changed meanwhile)?
        if (contact && usePrivacy.getState().prefs.contactsAddToGroups && room.getMyMembership() === "invite" && !attempted.has(room.roomId)) join(client, room.roomId);
      });
  }
}

export function watchFriendInvites(client: MatrixClient): () => void {
  const offFriends = useSocial.subscribe((s, p) => {
    if (s.friends === p.friends) return;
    asked.clear();
    autoJoinFriendInvites(client);
  });
  const offAgents = useAgents.subscribe((s, p) => {
    if (s.installs !== p.installs) autoJoinFriendInvites(client);
  });
  return () => {
    offFriends();
    offAgents();
  };
}
