import { describe, expect, it } from "vitest";
import { DEFAULT_PERMISSIONS } from "@w4/events";
import { ownerOf, participation, permissionLines, personaIn, sharedRooms } from "../ownership";

const LEO = "@agent-haring:w4.local";
const ME = "@ohad:w4.local";

describe("whose agent it is", () => {
  it("is who it says added it, else your 1:1 with it, else whom it started the conversation for", () => {
    const base = { kind: "group" as const, dmUserId: null, delegation: null, agentOwners: {} };
    expect(ownerOf({ ...base, agentOwners: { [LEO]: { owner: "@maya:w4.local", name: "Frida" } } }, LEO, ME)).toBe("@maya:w4.local");
    expect(ownerOf({ ...base, kind: "agent", dmUserId: LEO }, LEO, ME)).toBe(ME);
    expect(ownerOf({ ...base, delegation: { agent: LEO, onBehalfOf: "@dan:w4.local" } as never }, LEO, ME)).toBe("@dan:w4.local");
    expect(ownerOf(base, LEO, ME)).toBeNull();
  });

  it("carries the name, gender and picture its owner gave it", () => {
    expect(personaIn({ agentOwners: { [LEO]: { owner: ME, name: "Leo", gender: "male" } } }, LEO)).toEqual({ name: "Leo", gender: "male" });
    expect(personaIn({ agentOwners: {} }, LEO)).toEqual({});
  });
});

describe("profiles", () => {
  it("list the conversations you share, newest first", () => {
    const room = (roomId: string, lastTs: number, members: string[], membership: "join" | "invite" = "join") => ({
      roomId,
      lastTs,
      membership,
      members: members.map((userId) => ({ userId, membership: "join" as const })),
    });
    const rooms = [room("!a", 1, ["@maya:w4"]), room("!b", 3, ["@maya:w4", LEO]), room("!c", 2, [LEO]), room("!d", 9, ["@maya:w4"], "invite")];
    expect(sharedRooms(rooms as never[], "@maya:w4").map((r: { roomId: string }) => r.roomId)).toEqual(["!b", "!a"]);
  });

  it("say how an agent takes part, and whom it may reach", () => {
    expect(participation("owner", false, "you")).toBe("Reads and answers only you");
    expect(participation(undefined, true, "you")).toMatch(/one-to-one/);
    expect(participation("mention", false, "you")).toBe("Answers when mentioned");
    const lines = permissionLines(
      { ...DEFAULT_PERMISSIONS, people: { mode: "selected", allow: ["@maya:w4"] }, agents: { mode: "any", allow: [] } },
      { person: () => "Maya", group: (id) => id, agent: (id) => id },
    );
    expect(lines).toEqual({ people: "Maya", groups: "None", agents: "Any agent" });
  });
});
