// The notification choices the main process gets for the server's notifications (push-prefs.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PushPrefsSnapshot } from "../../../../shared/ipc";
import type { RoomSummary } from "../types";
import { last, snapshot } from "./fixtures";

const sent: PushPrefsSnapshot[] = [];
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal("window", { w4: { config: { platform: "darwin" }, push: { setPrefs: (p: PushPrefsSnapshot) => sent.push(p) } } });

const { pushSnapshot, wirePushPrefs } = await import("../push-prefs");
const { DEFAULT_NOTIFY_PREFS, usePreferences } = await import("../preferences");
const { summarize } = await import("../room-model");
const { useRooms } = await import("@/stores/rooms");

const sidebar = { pinned: [], workspaces: {}, archived: [], muted: ["!muted"], folders: [] };
const room = (roomId: string, ts: number, patch: Partial<RoomSummary> = {}): RoomSummary => ({
  ...summarize(snapshot({ roomId, lastEvent: last({ ts }) }), sidebar, () => false),
  ...patch,
});

afterEach(() => vi.useRealTimers());

describe("pushSnapshot", () => {
  it("carries your switches, muted conversations and each joined conversation's kind", () => {
    const rooms = [room("!dm", 3, { kind: "dm" }), room("!muted", 2, { kind: "group" }), room("!invite", 1, { membership: "invite" })];
    expect(pushSnapshot({ ...DEFAULT_NOTIFY_PREFS, groups: "mentions", keepNotifying: false }, rooms)).toEqual({
      enabled: true,
      preview: "full",
      sound: true,
      direct: true,
      groups: "mentions",
      agents: true,
      pausedUntil: null,
      keepNotifying: false,
      muted: ["!muted"],
      kinds: { "!dm": "dm", "!muted": "group" },
    });
  });
});

describe("wirePushPrefs", () => {
  it("sends the choices at once, then each change (debounced, never the same twice)", async () => {
    vi.useFakeTimers();
    sent.length = 0;
    const off = wirePushPrefs();
    expect(sent).toHaveLength(1);
    usePreferences.getState().setNotify({ preview: "sender" });
    usePreferences.getState().setNotify({ preview: "none" });
    await vi.advanceTimersByTimeAsync(1100);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.preview).toBe("none");
    useRooms.setState({ rooms: { ...useRooms.getState().rooms } });
    await vi.advanceTimersByTimeAsync(1100);
    expect(sent).toHaveLength(2);
    off();
  });
});
