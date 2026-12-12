// The first syncs (this device's copy, then the server's): the room list is in by the time "loaded" and "live" are
// (launch picks your last conversation from it).
import { EventEmitter } from "node:events";
import { ClientEvent, SyncState } from "matrix-js-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { snapshot } from "./fixtures";

// What the engine starts beside the room list (calls, continuity, invites, auto-delete…) and the desktop bridge.
vi.mock("@/core/config", () => ({ bridge: { setBadge: vi.fn() }, config: {} }));
vi.mock("@/core/preferences", () => ({ badgeEnabled: () => false }));
vi.mock("@/core/calls/presence", () => ({ onCallEvent: () => false, watchCalls: vi.fn(), unwatchCalls: vi.fn() }));
vi.mock("@/core/continuity", () => ({ startContinuity: () => () => undefined, onContinuityAccountData: vi.fn() }));
vi.mock("@/core/matrix/auto-join", () => ({ autoJoinFriendInvites: vi.fn(), watchFriendInvites: () => () => undefined }));
vi.mock("@/core/matrix/auto-delete", () => ({ startAutoDelete: () => () => undefined }));
vi.mock("@/core/matrix/sidebar", () => ({ sidebarActions: { startRecentClock: async () => undefined } }));
vi.mock("@/core/matrix/notify", () => ({ notifyIfNeeded: vi.fn() }));
vi.mock("@/core/matrix/incoming-verification", () => ({ onIncomingVerification: vi.fn() }));
vi.mock("@/core/matrix/crypto", () => ({ restoreHistoryFromBackup: vi.fn() }));
vi.mock("@/core/apps/registry", () => ({ appCalls: { handleResult: vi.fn() } }));
vi.mock("@/core/matrix/room-adapter", () => ({
  snapshotRoom: (room: { roomId: string }) => snapshot({ roomId: room.roomId, name: "Noa" }),
  previewOf: () => null,
}));

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});

const { attachEngine } = await import("@/core/matrix/engine");
const { useRooms } = await import("@/stores/rooms");

const noa = { roomId: "!noa:w4.local", getMyMembership: () => "join", isSpaceRoom: () => false };

function fakeClient(rooms = [noa]) {
  return Object.assign(new EventEmitter(), {
    rooms,
    getAccountData: () => undefined,
    getRooms: () => rooms,
    getRoom: (id: string) => rooms.find((r) => r.roomId === id) ?? null,
    getSafeUserId: () => "@ava:w4.local",
    getUserId: () => "@ava:w4.local",
  });
}

/** How many rooms the list had each time `key` turned true. */
function watch(key: "loaded" | "live"): { seen: number[]; stop: () => void } {
  const seen: number[] = [];
  const stop = useRooms.subscribe((s, p) => {
    if (s[key] && !p[key]) seen.push(Object.keys(s.rooms).length);
  });
  return { seen, stop };
}

describe("the first sync", () => {
  beforeEach(() => useRooms.getState().reset());

  it("puts the room list in before it marks it loaded", () => {
    const c = fakeClient();
    attachEngine(c as never);
    const loaded = watch("loaded");
    c.emit(ClientEvent.Sync, SyncState.Prepared, null, {});
    loaded.stop();
    expect(loaded.seen).toEqual([1]);
    expect(useRooms.getState().live).toBe(true);
  });

  it("from this device's copy, isn't live; the server's list is, and is in by then", () => {
    // A copy saved before Noa's conversation began (it's saved every few minutes at most).
    const c = fakeClient([]);
    attachEngine(c as never);
    const live = watch("live");
    c.emit(ClientEvent.Sync, SyncState.Prepared, null, { fromCache: true });
    expect(useRooms.getState()).toMatchObject({ loaded: true, live: false });
    c.rooms.push(noa);
    c.emit(ClientEvent.Sync, SyncState.Syncing, SyncState.Prepared, {});
    live.stop();
    expect(live.seen).toEqual([1]);
  });
});
