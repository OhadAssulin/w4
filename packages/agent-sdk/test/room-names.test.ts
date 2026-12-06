import { describe, expect, it } from "vitest";
import { syncRoomNames } from "../src/room/persona.js";
import type { AgentCore } from "../src/core.js";

/** A client with rooms: the agent's member event and owner state in each. */
function fakeCore(rooms: Record<string, { name: string; owner?: { owner: string; name?: string } }>) {
  const sent: Array<{ roomId: string; name: string }> = [];
  const client = {
    getJoinedRooms: async () => Object.keys(rooms),
    getRoomStateEvent: async (roomId: string, type: string) => {
      const r = rooms[roomId];
      if (!r) throw new Error("no room");
      if (type === "m.room.member") return { membership: "join", displayname: r.name, avatar_url: "mxc://x/y" };
      if (r.owner) return r.owner;
      throw new Error("M_NOT_FOUND");
    },
    sendStateEvent: async (roomId: string, _type: string, _key: string, content: { displayname: string }) => {
      sent.push({ roomId, name: content.displayname });
      return "$e";
    },
  };
  const core = {
    client,
    userId: "@agent-haring:w4",
    displayName: "Haring",
    log: { info: () => undefined, warn: () => undefined, debug: () => undefined },
    rooms: { invalidate: () => undefined },
  } as unknown as AgentCore;
  return { core, sent };
}

describe("syncRoomNames", () => {
  it("gives each room its owner's name for the agent, else its own; leaves rooms already right alone", async () => {
    const { core, sent } = fakeCore({
      "!typed": { name: "Artist" },
      "!frida": { name: "Haring", owner: { owner: "@ava:w4", name: "Frida" } },
      "!unnamed-owner": { name: "Artist", owner: { owner: "@ben:w4" } },
      "!fine": { name: "Leo", owner: { owner: "@cy:w4", name: "Leo" } },
    });
    expect(await syncRoomNames(core)).toBe(3);
    expect(sent).toEqual([
      { roomId: "!typed", name: "Haring" },
      { roomId: "!frida", name: "Frida" },
      { roomId: "!unnamed-owner", name: "Haring" },
    ]);
  });
});
