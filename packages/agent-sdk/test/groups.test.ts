// Adding people to a group for someone, a room's background for everyone, and links to a conversation.
import { describe, expect, it } from "vitest";
import { addToGroup, conversationLink, createLogger, parseConversationLink, setRoomBackground, withRoomBackground, type PlatformApi } from "../src/index.js";
import type { AgentCore } from "../src/core.js";

const log = createLogger({ agent: "test" }, "error");
const ROOM = "!group:w4.test";

function fakeCore(members: Record<string, string>, opts: { joined?: string[] } = {}) {
  const invites: unknown[] = [];
  const state: { type: string; content: unknown }[] = [];
  const core = {
    log,
    displayName: "Probe",
    rooms: { invalidate: () => undefined },
    client: {
      getJoinedRooms: async () => opts.joined ?? [ROOM],
      getRoomStateEvent: async (_room: string, type: string, key: string) => {
        if (type === "m.room.member" && members[key]) return { membership: members[key] };
        if (type === "w4.room") return { kind: "group", icon: "users" };
        throw new Error("M_NOT_FOUND");
      },
      getUserProfile: async () => ({ displayname: "Ben" }),
      doRequest: async (_m: string, path: string, _q: unknown, body: unknown) => (invites.push({ path, body }), {}),
      sendStateEvent: async (_room: string, type: string, _key: string, content: unknown) => (state.push({ type, content }), "$s"),
      uploadContent: async () => "mxc://w4.test/pic",
    },
  } as unknown as AgentCore;
  return { core, invites, state };
}

const outreach = (allowed: string[]) =>
  ({
    outreach: async (req: { people: string[]; agents: string[] }) => ({
      allowed: true,
      grantId: "og_1",
      expiresAt: null,
      targets: [...req.people, ...req.agents].map((t) => (allowed.includes(t) ? { target: t, kind: "person", allowed: true } : { target: t, kind: "person", allowed: false, reason: "Not a contact." })),
    }),
  }) as unknown as PlatformApi;

describe("addToGroup", () => {
  it("invites the people the person allowed, with who asked, and reports the rest", async () => {
    const { core, invites } = fakeCore({ "@ben:w4.test": "join", "@old:w4.test": "join" });
    const res = await addToGroup(core, outreach(["@noha:w4.test"]), { onBehalfOf: "@ben:w4.test", roomId: ROOM, people: ["@noha:w4.test", "@sam:w4.test", "@old:w4.test"] });
    expect(res.added).toEqual(["@noha:w4.test"]);
    expect(res.denied.map((d) => [d.target, d.reason])).toEqual([
      ["@old:w4.test", "Already in the group."],
      ["@sam:w4.test", "Not a contact."],
    ]);
    expect(invites).toEqual([{ path: `/_matrix/client/v3/rooms/${encodeURIComponent(ROOM)}/invite`, body: { user_id: "@noha:w4.test", reason: "Probe added you for Ben" } }]);
  });

  it("refuses when the agent or its person isn't in the group", async () => {
    const out = fakeCore({ "@ben:w4.test": "join" }, { joined: [] });
    expect((await addToGroup(out.core, outreach(["@noha:w4.test"]), { onBehalfOf: "@ben:w4.test", roomId: ROOM, people: ["@noha:w4.test"] })).denied[0]?.reason).toBe("The agent isn't in this group.");
    const left = fakeCore({ "@ben:w4.test": "leave" });
    const res = await addToGroup(left.core, outreach(["@noha:w4.test"]), { onBehalfOf: "@ben:w4.test", roomId: ROOM, people: ["@noha:w4.test"] });
    expect(res.added).toEqual([]);
    expect(left.invites).toEqual([]);
  });
});

describe("room backgrounds", () => {
  it("keeps the room's presentation and sets or clears the background", () => {
    expect(withRoomBackground({ kind: "group", icon: "plane" }, "dawn")).toEqual({ kind: "group", icon: "plane", background: "dawn" });
    expect(withRoomBackground({ kind: "dm", background: "dawn" }, null)).toEqual({ kind: "dm" });
    expect(withRoomBackground(null, "mxc://w4.test/x")).toEqual({ kind: "group", background: "mxc://w4.test/x" });
  });

  it("sets a preset or an uploaded picture, and refuses what W4 can't draw", async () => {
    const { core, state } = fakeCore({});
    expect(await setRoomBackground(core, ROOM, "ocean")).toBe("ocean");
    expect(await setRoomBackground(core, ROOM, { picture: new Uint8Array([1, 2, 3]), contentType: "image/png" })).toBe("mxc://w4.test/pic");
    expect(state.map((s) => (s.content as { background?: string }).background)).toEqual(["ocean", "mxc://w4.test/pic"]);
    await expect(setRoomBackground(core, ROOM, "knicks-orange")).rejects.toThrow(/Unknown background/);
    await expect(setRoomBackground(core, ROOM, { picture: new Uint8Array([1]), contentType: "text/html" })).rejects.toThrow(/must be an image/);
  });
});

describe("conversation links", () => {
  it("are matrix.to permalinks W4 opens in place", () => {
    expect(conversationLink(ROOM, "$e")).toBe("https://matrix.to/#/!group%3Aw4.test/%24e");
    expect(parseConversationLink(conversationLink(ROOM))).toEqual({ roomId: ROOM });
  });
});
