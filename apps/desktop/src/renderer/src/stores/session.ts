import type { Me } from "@w4/events";
import { create } from "zustand";
import type { CryptoStatus } from "@/core/matrix/crypto";
import type { VerificationView } from "@/core/matrix/verification";

export type Phase = "booting" | "signed-out" | "connecting" | "restore-error" | "onboarding" | "verify-device" | "ready";
export type SyncStatus = "idle" | "syncing" | "live" | "offline" | "error";

interface SessionState {
  phase: Phase;
  userId: string | null;
  deviceId: string | null;
  /** Profile from the Web4 API (handle, email…). Null when the API is unreachable. */
  me: Me | null;
  displayName: string;
  avatarUrl: string | null;
  sync: SyncStatus;
  crypto: CryptoStatus | null;
  /** Incoming or outgoing device verification shown as a modal. */
  verification: VerificationView;
  /** First sign-in on this account (shows onboarding). */
  isNew: boolean;
  error: string | null;
  /** Milliseconds from client start to the first usable sync (for diagnostics). */
  firstSyncMs: number | null;
  set: (patch: Partial<Omit<SessionState, "set">>) => void;
}

export const useSession = create<SessionState>((set) => ({
  phase: "booting",
  userId: null,
  deviceId: null,
  me: null,
  displayName: "",
  avatarUrl: null,
  sync: "idle",
  crypto: null,
  verification: { step: "idle" },
  isNew: false,
  error: null,
  firstSyncMs: null,
  set: (patch) => set(patch),
}));
