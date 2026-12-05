import { describe, expect, it } from "vitest";
import { buildSections, conversationAgent, inferKind, moveToWorkspace, nameAfterAgent, previewText, setArchived, summarize, togglePin, totalUnread } from "../room-model";
import type { MemberSummary } from "../types";
import { last, snapshot } from "./fixtures";

const noAgents = () => false;
const sidebar = { pinned: [] as string[], workspaces: {}, archived: [] as string[], muted: [] as string[], folders: [] };

describe("previewText", () => {
  it("uses 'Name: text' for others and 'You · text' for me", () => {
    expect(previewText(last({ senderName: "Neta", body: "And a week by the beach!" }))).toBe("Neta: And a week by the beach!");
    expect(previewText(last({ isMine: true, body: "How is my portfolio doing?" }))).toBe("You · How is my portfolio doing?");
  });
  it("describes apps, photos, files and encrypted events", () => {
    expect(previewText(last({ kind: "app", body: "Guitar Studio", senderName: "Scout" }))).toBe("Scout: Guitar Studio");
    expect(previewText(last({ kind: "image", body: "" }))).toBe("Maya: 📷 Photo");
    expect(previewText(last({ kind: "image", body: "Sunset from the roof" }))).toBe("Maya: 📷 Sunset from the roof");
    expect(previewText(last({ kind: "video", body: "" }))).toBe("Maya: 🎬 Video");
    expect(previewText(last({ kind: "voice", body: "0:07", isMine: true }))).toBe("You · 🎤 Voice message (0:07)");
    expect(previewText(last({ kind: "file", body: "Lease.pdf" }), [], false)).toBe("📎 Lease.pdf");
    expect(previewText(last({ kind: "encrypted" }))).toBe("Maya: Encrypted message");
    expect(previewText(last({ isMine: true, body: "Dinner on Thursday?" }), [], false)).toBe("Dinner on Thursday?");
    expect(previewText(null, ["Glory"], false)).toBe("typing…");
  });
  it("shows typing first", () => {
    expect(previewText(last({}), ["Dani"])).toBe("Dani is typing…");
    expect(previewText(last({}), ["Dani", "Leo"])).toBe("Several people are typing…");
  });
  it("strips markdown from previews", () => {
    expect(previewText(last({ senderName: "Glory", body: "Here's the plan: **Sat 5 Dec**, see [the map](https://x.y) and `9:30`" }))).toBe(
      "Glory: Here's the plan: Sat 5 Dec, see the map and 9:30",
    );
  });
  it("collapses whitespace and truncates long bodies", () => {
    const body = `line one\n\nline two ${"x".repeat(300)}`;
    const p = previewText(last({ body }));
    expect(p.startsWith("Maya: line one line two")).toBe(true);
    expect(p.endsWith("…")).toBe(true);
  });
});

describe("summaries and sections", () => {
  const rooms = [
    summarize(snapshot({ roomId: "!a", name: "My next guitar", meta: { kind: "activity", icon: "guitar" }, lastEvent: last({ ts: 500 }) }), { ...sidebar, pinned: ["!b", "!a"] }, noAgents),
    summarize(snapshot({ roomId: "!b", name: "Next Trip", lastEvent: last({ ts: 100 }) }), { ...sidebar, pinned: ["!b", "!a"] }, noAgents),
    summarize(snapshot({ roomId: "!c", name: "Mom", dmUserId: "@mom:w4.local", lastEvent: last({ ts: 900 }), unread: 2 }), sidebar, noAgents),
    summarize(snapshot({ roomId: "!d", name: "Weekend crew", lastEvent: last({ ts: 300 }) }), { ...sidebar, workspaces: { "!d": "community" } }, noAgents),
    summarize(snapshot({ roomId: "!e", name: "Old", lastEvent: last({ ts: 950 }) }), { ...sidebar, archived: ["!e"] }, noAgents),
    summarize(snapshot({ roomId: "!f", name: "Invite", membership: "invite", inviterName: "Leo" }), sidebar, noAgents),
  ];
  it("keeps pinned order from account data and sorts recent by recency", () => {
    const s = buildSections(rooms, { pinned: ["!b", "!a"], workspaces: { "!d": "community" }, archived: ["!e"], muted: [], folders: [] }, "personal");
    expect(s.pinned.map((r) => r.roomId)).toEqual(["!b", "!a"]);
    expect(s.recent.map((r) => r.roomId)).toEqual(["!c"]);
    expect(s.archived.map((r) => r.roomId)).toEqual(["!e"]);
    expect(s.invites.map((r) => r.roomId)).toEqual(["!f"]);
  });
  it("filters by workspace", () => {
    const s = buildSections(rooms, sidebar, "community");
    expect(s.recent.map((r) => r.roomId)).toEqual(["!d"]);
  });
  it("derives icon and kind", () => {
    expect(rooms[0]?.icon).toBe("guitar");
    expect(rooms[2]?.kind).toBe("dm");
    expect(rooms[2]?.icon).toBe("message-circle");
    expect(rooms[3]?.icon).toBe("users");
    expect(rooms[5]?.preview).toBe("Leo invited you");
  });
  it("counts unread including invites", () => {
    expect(totalUnread(rooms)).toBe(3);
  });
  it("detects agent DMs", () => {
    expect(inferKind(snapshot({ roomId: "!s", dmUserId: "@agent-scout:w4.local" }), (id) => id.startsWith("@agent-"))).toBe("agent");
  });
});

describe("sidebar edits", () => {
  it("pins, unpins and archives", () => {
    const pinned = togglePin(sidebar, "!a");
    expect(pinned.pinned).toEqual(["!a"]);
    expect(togglePin(pinned, "!a").pinned).toEqual([]);
    const archived = setArchived(pinned, "!a", true);
    expect(archived.archived).toEqual(["!a"]);
    expect(archived.pinned).toEqual([]);
    expect(togglePin(archived, "!a").archived).toEqual([]);
  });
  it("moves between workspaces (personal is the default)", () => {
    const work = moveToWorkspace(sidebar, "!a", "work");
    expect(work.workspaces).toEqual({ "!a": "work" });
    expect(moveToWorkspace(work, "!a", "personal").workspaces).toEqual({});
  });
});

describe("a conversation with one agent", () => {
  const haring = (patch: Partial<MemberSummary> = {}): MemberSummary => ({ userId: "@agent-haring:w4.local", name: "Haring", avatarUrl: null, isAgent: true, membership: "join", powerLevel: 0, ...patch });
  const person: MemberSummary = { userId: "@dana:w4.local", name: "Dana", avatarUrl: null, isAgent: false, membership: "join", powerLevel: 0 };
  const renamed = haring({ name: "Keith", realName: "Haring" });

  it("started from the Agent Store goes by your name for the agent", () => {
    expect(nameAfterAgent("Haring", [renamed])).toBe("Keith");
    expect(nameAfterAgent("Haring", [haring()])).toBe("Haring");
    // A name of its own, or someone else in it: the conversation keeps its name.
    expect(nameAfterAgent("Final Art reading group", [renamed])).toBe("Final Art reading group");
    expect(nameAfterAgent("Haring", [renamed, person])).toBe("Haring");
  });

  it("wears the agent's face when it's just you and the agent", () => {
    expect(conversationAgent({ kind: "activity", dmUserId: null, name: "Keith", members: [renamed] })).toBe("@agent-haring:w4.local");
    expect(conversationAgent({ kind: "activity", dmUserId: null, name: "Haring", members: [haring()] })).toBe("@agent-haring:w4.local");
    expect(conversationAgent({ kind: "agent", dmUserId: "@agent-haring:w4.local", name: "Haring", members: [haring()] })).toBe("@agent-haring:w4.local");
    // Named for a topic, or with people in it: the conversation's own icon.
    expect(conversationAgent({ kind: "activity", dmUserId: null, name: "Papers to read", members: [haring()] })).toBeUndefined();
    expect(conversationAgent({ kind: "group", dmUserId: null, name: "Haring", members: [haring(), person] })).toBeUndefined();
    expect(conversationAgent({ kind: "dm", dmUserId: "@dana:w4.local", name: "Dana", members: [person] })).toBeUndefined();
  });
});
