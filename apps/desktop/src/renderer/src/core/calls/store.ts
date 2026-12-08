// Call state for the UI: the call I'm in, who is in each room's call, and incoming rings.
import type { LocalVideoTrack, RemoteVideoTrack } from "livekit-client";
import { create } from "zustand";

export type CallStatus = "connecting" | "connected" | "reconnecting";

export interface CallParticipant {
  /** LiveKit identity: "<user id>:<device id>". */
  identity: string;
  userId: string;
  isLocal: boolean;
  micOn: boolean;
  speaking: boolean;
  camera: LocalVideoTrack | RemoteVideoTrack | null;
  screen: LocalVideoTrack | RemoteVideoTrack | null;
  /** Media from this person is end-to-end encrypted. */
  encrypted: boolean;
}

export interface ActiveCall {
  roomId: string;
  status: CallStatus;
  micOn: boolean;
  camOn: boolean;
  sharing: boolean;
  startedAt: number;
}

export interface IncomingCall {
  roomId: string;
  eventId: string;
  senderId: string;
  video: boolean;
  expiresAt: number;
}

interface CallsState {
  active: ActiveCall | null;
  participants: CallParticipant[];
  /** User ids currently in each room's call (from MatrixRTC memberships). */
  inCall: Record<string, string[]>;
  incoming: IncomingCall | null;
  /** While in a call, the right-hand panel can show the call or the room's app (a phone: or the chat, under a call bar). */
  panel: "call" | "app" | "chat";
  set: (patch: Partial<Omit<CallsState, "set">>) => void;
  setActive: (patch: Partial<ActiveCall>) => void;
  setInCall: (roomId: string, userIds: string[]) => void;
  reset: () => void;
}

export const useCalls = create<CallsState>((set) => ({
  active: null,
  participants: [],
  inCall: {},
  incoming: null,
  panel: "call",
  set: (patch) => set(patch),
  setActive: (patch) => set((s) => (s.active ? { active: { ...s.active, ...patch } } : {})),
  setInCall: (roomId, userIds) =>
    set((s) => {
      // Nobody in a call that wasn't one: nothing changes (every room reports in when calls are watched).
      if (!userIds.length && !Object.hasOwn(s.inCall, roomId)) return s;
      const inCall = { ...s.inCall };
      if (userIds.length) inCall[roomId] = userIds;
      else delete inCall[roomId];
      return { inCall };
    }),
  reset: () => set({ active: null, participants: [], inCall: {}, incoming: null, panel: "call" }),
}));
