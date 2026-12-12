// Launch: back in the conversation you left open, even when this device's copy of the room list is older.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomSummary } from "../types";
import { last, snapshot } from "./fixtures";

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});

const { openLastRoom, rememberRoom } = await import("../launch");
const { summarize } = await import("../room-model");
const { useRooms } = await import("@/stores/rooms");
const { useUi } = await import("@/stores/ui");

const sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const room = (roomId: string, ts: number): RoomSummary => summarize(snapshot({ roomId, lastEvent: last({ ts }) }), sidebar, () => false);
const list = (...rooms: RoomSummary[]) => Object.fromEntries(rooms.map((r) => [r.roomId, r]));
const view = () => useUi.getState().view;
const noa = room("!noa", 900);
const haring = room("!haring", 100);

describe("launch", () => {
  beforeEach(() => {
    saved.clear();
    useRooms.getState().reset();
    useUi.getState().go({ type: "home" });
    rememberRoom("personal", "!haring");
  });

  it("opens the conversation you left open", () => {
    openLastRoom();
    useRooms.getState().setRooms(list(noa, haring));
    useRooms.getState().setLoaded(true, false);
    expect(view()).toEqual({ type: "room", roomId: "!haring" });
  });

  it("waits for it when this device's copy doesn't have it yet (it's minutes old)", () => {
    openLastRoom();
    useRooms.getState().setLoaded(true, false);
    expect(view()).toEqual({ type: "home" });
    useRooms.getState().setRooms(list(noa, haring));
    expect(view()).toEqual({ type: "room", roomId: "!haring" });
  });

  it("opens the most recent one when the server's list doesn't have it either (you left it)", () => {
    openLastRoom();
    useRooms.getState().setRooms(list(noa));
    useRooms.getState().setLoaded(true, false);
    expect(view()).toEqual({ type: "home" });
    useRooms.getState().setLoaded(true, true);
    expect(view()).toEqual({ type: "room", roomId: "!noa" });
  });

  it("leaves you where you went while it waited", () => {
    openLastRoom();
    useRooms.getState().setLoaded(true, false);
    useUi.getState().go({ type: "store" });
    useRooms.getState().setRooms(list(noa, haring));
    useRooms.getState().setLoaded(true, true);
    expect(view()).toEqual({ type: "store" });
  });

  it("stops when you stop it", () => {
    const stop = openLastRoom();
    stop();
    useRooms.getState().setRooms(list(noa, haring));
    useRooms.getState().setLoaded(true, true);
    expect(view()).toEqual({ type: "home" });
  });
});
