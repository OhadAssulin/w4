// Which invites join on their own (core/matrix/auto-join.ts). Pure, unit tested.
import { isAgentMxid } from "@w4/events";

export interface InviteFacts {
  inviter: string;
  /** The invite is for a direct chat (m.room.member is_direct). */
  direct: boolean;
  /** The inviter is one of your contacts. */
  friend: boolean;
  /** The inviter is an agent you added. */
  myAgent: boolean;
  /** Settings: your contacts (and their agents) may add you to groups. */
  contactsAdd: boolean;
}

/** Pure: join now, ask W4 whom an agent acted for, or leave the invite for you to decide. */
export function inviteDecision(f: InviteFacts): "join" | "ask" | "wait" {
  if (f.myAgent) return "join";
  if (f.friend) return f.direct || f.contactsAdd ? "join" : "wait";
  if (isAgentMxid(f.inviter)) return f.contactsAdd ? "ask" : "wait";
  return "wait";
}
