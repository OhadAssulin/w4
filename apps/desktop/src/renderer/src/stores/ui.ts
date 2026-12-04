import type { Workspace } from "@w4/events";
import { create } from "zustand";

export type View =
  | { type: "home" }
  | { type: "room"; roomId: string }
  | { type: "store"; tab?: StoreTab; agentId?: string }
  | { type: "oldweb" }
  | { type: "people" }
  | { type: "settings"; tab?: SettingsTab };

export type StoreTab = "agents" | "mine" | "capabilities" | "developer";
/** What to do once a paid agent is added at checkout. */
export type AccessNext = "configure" | "start" | "goto" | "add-to";
export type SettingsTab = "profile" | "account" | "security" | "notifications" | "appearance" | "calls" | "developer";
export type Layout = "chat" | "split" | "app";

export type Modal =
  | { type: "new-conversation"; agentMxid?: string; userId?: string }
  | { type: "invite"; roomId: string; tab?: "people" | "agents" }
  | { type: "add-agent-to-room"; agentMxid: string }
  | { type: "checkout"; agentId: string; next: AccessNext; prompt?: string }
  /** Your name and picture for a person or an agent. */
  | { type: "personalize"; userId: string }
  /** A new profile, or editing one (its id). */
  | { type: "profile"; id?: string }
  | { type: "share-url"; url: string; title?: string }
  | { type: "invite-link"; token: string }
  | { type: "sign-out" }
  | { type: "verify-device"; deviceId?: string }
  | { type: "recovery-key" };

/** "W4 as an agent": the app shows that agent's conversations, read-only. */
export interface Perspective {
  agentId: string;
  agentMxid: string;
  roomId: string | null;
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error" | "success";
}

interface UiState {
  view: View;
  layoutByRoom: Record<string, Layout>;
  /** App instance (app card event id) open in each room's panel. */
  openApp: Record<string, string | null>;
  /** The thread (root event id) open beside each room's conversation. */
  openThread: Record<string, string | null>;
  paletteOpen: boolean;
  /** The ⌘T box: open a person, agent, conversation or website. */
  launcherOpen: boolean;
  permissionsOpen: boolean;
  sidebarCollapsed: boolean;
  workspace: Workspace;
  modal: Modal | null;
  perspective: Perspective | null;
  /** Full screen: a website fills the window, W4's sidebar and header hide. */
  immersive: boolean;
  toasts: Toast[];
  focused: boolean;
  go: (view: View) => void;
  setLayout: (roomId: string, layout: Layout) => void;
  openAppIn: (roomId: string, appEventId: string | null, layout?: Layout) => void;
  showThread: (roomId: string, rootId: string | null) => void;
  set: (patch: Partial<Pick<UiState, "paletteOpen" | "launcherOpen" | "permissionsOpen" | "sidebarCollapsed" | "workspace" | "modal" | "focused" | "perspective" | "immersive">>) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

let toastId = 1;

export const useUi = create<UiState>((set, get) => ({
  view: { type: "home" },
  layoutByRoom: {},
  openApp: {},
  openThread: {},
  paletteOpen: false,
  launcherOpen: false,
  permissionsOpen: false,
  sidebarCollapsed: false,
  // The profile this device opened last (core/profiles.ts writes it).
  workspace: localStorage.getItem("w4.profile") || "personal",
  modal: null,
  perspective: null,
  immersive: false,
  toasts: [],
  focused: true,
  go: (view) => set({ view, paletteOpen: false, launcherOpen: false }),
  setLayout: (roomId, layout) => set((s) => ({ layoutByRoom: { ...s.layoutByRoom, [roomId]: layout } })),
  openAppIn: (roomId, appEventId, layout) =>
    set((s) => ({
      openApp: { ...s.openApp, [roomId]: appEventId },
      layoutByRoom: {
        ...s.layoutByRoom,
        [roomId]: appEventId ? (layout ?? (s.layoutByRoom[roomId] === "app" ? "app" : "split")) : "chat",
      },
    })),
  showThread: (roomId, rootId) => set((s) => ({ openThread: { ...s.openThread, [roomId]: rootId }, permissionsOpen: rootId ? false : s.permissionsOpen })),
  set: (patch) => set(patch),
  toast: (text, tone = "info") => {
    const id = toastId++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => get().dismissToast(id), tone === "error" ? 6000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function activeRoomId(view: View): string | null {
  return view.type === "room" ? view.roomId : null;
}
