import { useEffect } from "react";
import { loadMembers } from "@/core/matrix/rooms-admin";
import { refreshRoom } from "@/core/matrix/engine";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";

export function useRoom(roomId: string): RoomSummary | undefined {
  return useRooms((s) => s.rooms[roomId]);
}

const EMPTY: RoomTimeline = {
  items: [],
  canPaginate: false,
  paginating: false,
  appStates: {},
  mandates: [],
  spends: [],
  agentModes: {},
  agentCapabilities: {},
  threads: {},
  sites: {},
  loaded: false,
};

/** Subscribes to a room's timeline and loads its full member list once. */
export function useRoomTimeline(roomId: string): RoomTimeline {
  useEffect(() => {
    refreshRoom(roomId);
    void loadMembers(roomId)
      .then(() => refreshRoom(roomId))
      .catch(() => undefined);
  }, [roomId]);
  return useTimeline((s) => s.byRoom[roomId]) ?? EMPTY;
}

export function useIsAgentDm(room: RoomSummary | undefined): boolean {
  return room?.kind === "agent";
}
