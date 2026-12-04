import { describe, expect, it } from "vitest";
import { activeMention, filterCandidates, insertMention, mentionsUser, resolveMentions } from "../mentions";

const maya = { userId: "@maya:w4.local", name: "Maya", isAgent: false };
const mayaRoth = { userId: "@mroth:w4.local", name: "Maya Roth", isAgent: false };
const scout = { userId: "@agent-scout:w4.local", name: "Scout", isAgent: true };

describe("mentions", () => {
  it("detects an in-progress mention before the caret", () => {
    expect(activeMention("hey @sc", 7)).toEqual({ query: "sc", start: 4 });
    expect(activeMention("@", 1)).toEqual({ query: "", start: 0 });
    expect(activeMention("email@domain", 12)).toBeNull();
  });
  it("ranks candidates by prefix then word match", () => {
    expect(filterCandidates([maya, mayaRoth, scout], "ro").map((c) => c.name)).toEqual(["Maya Roth"]);
    expect(filterCandidates([maya, scout], "s")[0]?.name).toBe("Scout");
  });
  it("inserts the picked name", () => {
    const q = activeMention("ask @sc", 7);
    expect(q).not.toBeNull();
    expect(insertMention("ask @sc", q!, scout)).toEqual({ text: "ask @Scout ", caret: 11 });
  });
  it("builds m.mentions and pills only for mentions still in the text", () => {
    const r = resolveMentions("@Scout what does @Maya Roth think? <b>", [scout, mayaRoth, maya]);
    expect(r.userIds).toEqual(["@agent-scout:w4.local", "@mroth:w4.local"]);
    expect(r.html).toContain('<a href="https://matrix.to/#/%40agent-scout%3Aw4.local">Scout</a>');
    expect(r.html).toContain(">Maya Roth</a> think? &lt;b&gt;");
    expect(resolveMentions("no mentions", [scout])).toEqual({ userIds: [], html: null });
  });
  it("recognises mentions of me", () => {
    expect(mentionsUser({ "m.mentions": { user_ids: ["@me:w4.local"] } }, "@me:w4.local")).toBe(true);
    expect(mentionsUser({ body: "hi" }, "@me:w4.local")).toBe(false);
  });
});

describe("renamed people", () => {
  it("are found by either name and mentioned by their real one", async () => {
    const { filterCandidates, insertMention } = await import("../mentions");
    const maya = { userId: "@maya:w4", name: "Maya Cohen", label: "Sis", isAgent: false };
    expect(filterCandidates([maya], "sis")).toEqual([maya]);
    expect(filterCandidates([maya], "may")).toEqual([maya]);
    expect(insertMention("hi @si", { start: 3, query: "si" }, maya).text).toBe("hi @Maya Cohen ");
  });
});
