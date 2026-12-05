import { describe, expect, it } from "vitest";
import { AgentLoopGuard, decideResponse, textMentions, type RespondInput } from "../src/respond.js";

const base: RespondInput = {
  myUserId: "@agent-scout:w4.local",
  myNames: ["Scout", "scout", "agent-scout"],
  sender: "@maya:w4.local",
  senderIsAgent: false,
  isDirect: false,
  msgtype: "m.text",
  body: "hello everyone",
};

describe("decideResponse", () => {
  it("always answers in direct rooms", () => {
    expect(decideResponse({ ...base, isDirect: true })).toMatchObject({ shouldRespond: true, reason: "direct" });
  });
  it("stays quiet in groups unless addressed", () => {
    expect(decideResponse(base)).toMatchObject({ shouldRespond: false, reason: "not-addressed" });
  });
  it("answers intentional mentions", () => {
    const d = decideResponse({ ...base, body: "what do you think?", mentions: { user_ids: ["@agent-scout:w4.local"] } });
    expect(d).toMatchObject({ shouldRespond: true, mentionsMe: true, reason: "mention" });
  });
  it("answers its name typed in the text, with or without @", () => {
    expect(decideResponse({ ...base, body: "Scout, which one?", mentions: {} }).shouldRespond).toBe(true);
    expect(decideResponse({ ...base, body: "hey @scout" }).shouldRespond).toBe(true);
    expect(decideResponse({ ...base, body: "the boyscouts are here" }).shouldRespond).toBe(false);
  });
  it("answers matrix.to pills in formatted bodies", () => {
    const formattedBody = '<a href="https://matrix.to/#/@agent-scout:w4.local">Scout</a> hi';
    expect(decideResponse({ ...base, body: "S hi", formattedBody }).mentionsMe).toBe(true);
  });
  it("answers replies to its messages", () => {
    expect(decideResponse({ ...base, replyToSender: "@agent-scout:w4.local" })).toMatchObject({ shouldRespond: true, reason: "reply", isReplyToMe: true });
  });
  it("follows the conversation in active mode", () => {
    expect(decideResponse({ ...base, mode: "active" })).toMatchObject({ shouldRespond: true, reason: "active" });
  });
  it("never answers itself, edits or notices", () => {
    expect(decideResponse({ ...base, isDirect: true, sender: base.myUserId }).shouldRespond).toBe(false);
    expect(decideResponse({ ...base, isDirect: true, isEdit: true }).shouldRespond).toBe(false);
    expect(decideResponse({ ...base, isDirect: true, msgtype: "m.notice" }).shouldRespond).toBe(false);
  });
  it("only answers other agents when they explicitly address it", () => {
    const agent = { ...base, sender: "@agent-glory:w4.local", senderIsAgent: true };
    expect(decideResponse({ ...agent, isDirect: true }).shouldRespond).toBe(false);
    expect(decideResponse({ ...agent, mode: "active" }).shouldRespond).toBe(false);
    expect(decideResponse({ ...agent, body: "Scout?" }).shouldRespond).toBe(false);
    expect(decideResponse({ ...agent, mentions: { user_ids: [base.myUserId] } }).shouldRespond).toBe(true);
  });
});

describe("only its owner", () => {
  it("answers its owner and no one else, mentions included", () => {
    const owner = "@ohad:w4.local";
    const mode = { ...base, mode: "owner" as const, owner };
    expect(decideResponse({ ...mode, sender: owner, body: "show me the dashboard" })).toMatchObject({ shouldRespond: true, reason: "owner" });
    expect(decideResponse({ ...mode, sender: "@maya:w4.local", body: "hey", mentions: { user_ids: ["@agent-scout:w4.local"] } })).toMatchObject({
      shouldRespond: false,
      reason: "not-owner",
    });
    // No owner known yet: nobody.
    expect(decideResponse({ ...mode, owner: undefined, sender: owner })).toMatchObject({ shouldRespond: false });
  });
});

describe("textMentions", () => {
  it("ignores very short names", () => {
    expect(textMentions("a b c", ["a"])).toBe(false);
  });
  it("handles regex characters in names", () => {
    expect(textMentions("ask C++ Bot please", ["C++ Bot"])).toBe(true);
  });
});

describe("AgentLoopGuard", () => {
  it("caps agent-triggered turns per room and window", () => {
    const g = new AgentLoopGuard(2, 1000);
    expect(g.allow("r", 0)).toBe(true);
    expect(g.allow("r", 10)).toBe(true);
    expect(g.allow("r", 20)).toBe(false);
    expect(g.allow("other", 20)).toBe(true);
    expect(g.allow("r", 2000)).toBe(true);
  });
});
