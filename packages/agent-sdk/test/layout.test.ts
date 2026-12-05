import { singleChatLayout, splitArea, type RoomLayout } from "@w4/events";
import { describe, expect, it } from "vitest";
import { roomInfoFromState } from "../src/matrix/rooms.js";
import { addToRoomLayout, LayoutPermissionError } from "../src/room/layout.js";
import type { AgentCore } from "../src/core.js";
import type { RoomInfo } from "../src/types.js";

const ME = "@agent-noa:w4.test";
const layout = splitArea(singleChatLayout(), "main", "row", { id: "web", kind: "website", ref: "$site" });

describe("the room's layout, from the agent's side", () => {
  const state = (level: number) => [
    { type: "m.room.create", state_key: "", sender: "@alex:w4.test", content: { room_version: "12" } },
    { type: "m.room.power_levels", state_key: "", sender: "@alex:w4.test", content: { users: { [ME]: level }, events: { "w4.layout": 25 } } },
    { type: "w4.layout", state_key: "", sender: "@alex:w4.test", content: layout },
    { type: "m.room.member", state_key: ME, sender: ME, content: { membership: "join", displayname: "Noa" } },
  ];

  it("sees the layout, and may change it once granted", () => {
    expect(roomInfoFromState("!r", ME, state(0)).layout).toEqual(layout);
    expect(roomInfoFromState("!r", ME, state(0)).canEditLayout).toBe(false);
    expect(roomInfoFromState("!r", ME, state(25)).canEditLayout).toBe(true);
    // The creator of a v12 room may, without being listed.
    expect(roomInfoFromState("!r", "@alex:w4.test", state(0)).canEditLayout).toBe(true);
  });

  it("an invalid layout counts as none", () => {
    const bad = [...state(25).filter((e) => e.type !== "w4.layout"), { type: "w4.layout", state_key: "", sender: "@alex:w4.test", content: { version: 1, root: { type: "area", id: "x", kind: "app" } } }];
    expect(roomInfoFromState("!r", ME, bad).layout).toBeNull();
  });
});

function fakeCore(info: Partial<RoomInfo>) {
  const sent: { type: string; content: RoomLayout }[] = [];
  const core = {
    rooms: { info: async () => ({ layout: null, canEditLayout: false, ...info }) as RoomInfo, invalidate: () => undefined },
    client: { sendStateEvent: async (_r: string, type: string, _k: string, content: RoomLayout) => (sent.push({ type, content }), "$s") },
  } as unknown as AgentCore;
  return { core, sent };
}

describe("an agent placing what it makes", () => {
  it("adds its app beside the others when it may", async () => {
    const { core, sent } = fakeCore({ layout, canEditLayout: true });
    expect(await addToRoomLayout(core, "!r", { kind: "app", ref: "$app" })).toBe(true);
    expect(sent[0]?.type).toBe("w4.layout");
    expect(JSON.stringify(sent[0]?.content)).toContain("$app");
  });

  it("doesn't split a room without a layout, add twice, or act without permission", async () => {
    const none = fakeCore({ layout: null, canEditLayout: true });
    expect(await addToRoomLayout(none.core, "!r", { kind: "app", ref: "$app" })).toBe(false);
    const twice = fakeCore({ layout, canEditLayout: true });
    expect(await addToRoomLayout(twice.core, "!r", { kind: "website", ref: "$site" })).toBe(false);
    expect(none.sent.length + twice.sent.length).toBe(0);
    await expect(addToRoomLayout(fakeCore({ layout, canEditLayout: false }).core, "!r", { kind: "app", ref: "$app" })).rejects.toBeInstanceOf(LayoutPermissionError);
  });
});
