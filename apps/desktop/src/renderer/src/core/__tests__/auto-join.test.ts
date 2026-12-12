// Which invites join on their own: your agents', your contacts', and agents' acting for your contacts.
import { describe, expect, it } from "vitest";
import { inviteDecision, type InviteFacts } from "../invite-decision";

const facts = (f: Partial<InviteFacts>): InviteFacts => ({ inviter: "@sam:w4.local", direct: false, friend: false, myAgent: false, contactsAdd: true, ...f });

describe("auto-join", () => {
  it("joins your own agents' and your contacts' invites", () => {
    expect(inviteDecision(facts({ inviter: "@agent-noa:w4.local", myAgent: true }))).toBe("join");
    expect(inviteDecision(facts({ friend: true }))).toBe("join");
  });

  it("asks W4 whom another agent acted for", () => {
    expect(inviteDecision(facts({ inviter: "@agent-probe:w4.local" }))).toBe("ask");
  });

  it("leaves strangers' invites for you", () => {
    expect(inviteDecision(facts({}))).toBe("wait");
    expect(inviteDecision(facts({ direct: true }))).toBe("wait");
  });

  it("with contacts adding you turned off: their groups and their agents wait, their direct chats don't", () => {
    expect(inviteDecision(facts({ friend: true, contactsAdd: false }))).toBe("wait");
    expect(inviteDecision(facts({ inviter: "@agent-probe:w4.local", contactsAdd: false }))).toBe("wait");
    expect(inviteDecision(facts({ friend: true, direct: true, contactsAdd: false }))).toBe("join");
    expect(inviteDecision(facts({ inviter: "@agent-noa:w4.local", myAgent: true, contactsAdd: false }))).toBe("join");
  });
});
