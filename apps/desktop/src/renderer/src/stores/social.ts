import type { Friend, FriendRequest, Profile } from "@w4/events";
import { create } from "zustand";

interface SocialState {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  blocked: Profile[];
  loaded: boolean;
  error: string | null;
  set: (patch: Partial<Omit<SocialState, "set">>) => void;
}

export const useSocial = create<SocialState>((set) => ({
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  loaded: false,
  error: null,
  set: (patch) => set(patch),
}));
