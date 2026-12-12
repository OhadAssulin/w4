import type { Workspace } from "@w4/events";
import { create } from "zustand";
import { closeTab, openTab, parsePlaces, withPlace, type AppPlace } from "@/core/app-tabs";

const PLACES_KEY = "w4.appPlaces";
const savePlaces = (p: Record<string, AppPlace>) => {
  localStorage.setItem(PLACES_KEY, JSON.stringify(p));
  return p;
};

export type View =
  | { type: "home" }
  | { type: "room"; roomId: string }
  | { type: "store"; tab?: StoreTab; agentId?: string }
  | { type: "oldweb" }
  /** An agent's app on its own, from its sidebar tab (the card stays in its conversation). */
  | { type: "app"; roomId: string; eventId: string }
  | { type: "people" }
  | { type: "settings"; tab?: SettingsTab };

export type StoreTab = "agents" | "mine" | "capabilities" | "developer";
/** What to do once a paid agent is added at checkout. */
export type AccessNext = "configure" | "start" | "goto" | "add-to";
export type SettingsTab = "profile" | "account" | "security" | "passwords" | "ai" | "notifications" | "appearance" | "shortcuts" | "conversations" | "calls" | "developer";
export type Layout = "chat" | "split" | "app";
export type SidebarMode = "docked" | "undocked";
const SIDEBAR_MODE_KEY = "w4.sidebarMode";
const ADDRESS_BAR_KEY = "w4.addressBar";
const TITLE_BAR_KEY = "w4.titleBar";
const SITE_TITLE_BAR_KEY = "w4.siteTitleBar";

export type Modal =
  | { type: "new-conversation"; agentMxid?: string; userId?: string }
  | { type: "invite"; roomId: string; tab?: "people" | "agents" }
  | { type: "add-agent-to-room"; agentMxid: string }
  | { type: "checkout"; agentId: string; next: AccessNext; prompt?: string }
  /** An agent's abilities: which you use, and the price of paid ones (`focus`: the one to show first). */
  | { type: "abilities"; agentId: string; focus?: string }
  /** Your name and picture for a person or an agent. */
  | { type: "personalize"; userId: string }
  /** Someone's profile: a person or an agent (its type, owner, gender…), seen from a conversation. */
  | { type: "member"; userId: string; roomId?: string }
  /** A new profile, or editing one (its id). */
  | { type: "profile"; id?: string }
  /** A new sidebar folder (with `roomId` in it), or renaming one (its id). */
  | { type: "folder"; roomId?: string; id?: string }
  /** Naming a group conversation (everyone sees it). */
  | { type: "rename-room"; roomId: string }
  /**
   * Your name for a sidebar tab (only you see it): `key` its key in w4.sidebar `titles`, or
   * `siteId` an open website that isn't pinned (named on this device); `own`: its own name.
   */
  | { type: "rename-tab"; key: string; siteId?: number; current: string; own: string }
  /** Deleting a folder: keep its conversations (back to Recent) or delete them too. */
  | { type: "delete-folder"; id: string }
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
  /** App instance (app card event id) showing in each room's side panel. */
  openApp: Record<string, string | null>;
  /** The apps open as tabs in each room's side panel, in order. */
  appTabs: Record<string, string[]>;
  /** Where you moved apps (app card event id → in the conversation or the side panel). Kept on this device. */
  appPlaces: Record<string, AppPlace>;
  /** The thread (root event id) open beside each room's conversation. */
  openThread: Record<string, string | null>;
  paletteOpen: boolean;
  /** The ⌘T box: open a person, agent, conversation or website. */
  launcherOpen: boolean;
  /** A phone's tab switcher: every open conversation, website and app tab as a card (components/switcher). */
  switcherOpen: boolean;
  permissionsOpen: boolean;
  /**
   * The sidebar, Arc / Dia style: docked on the left, or undocked (hidden; it
   * slides out over the content when the cursor reaches the window's left edge).
   * Remembered on this device.
   */
  sidebarMode: SidebarMode;
  /** Websites show their address bar (back, forward, the address…); hidden: the page gets that room. On this device. */
  addressBar: boolean;
  setAddressBar: (shown: boolean) => void;
  /**
   * A conversation's title bar, like the sidebar: docked (always there), or undocked
   * (hidden; it slides down when the cursor reaches the top of the conversation). On this device.
   */
  titleBar: SidebarMode;
  setTitleBar: (mode: SidebarMode) => void;
  /** Websites' title bar (the site, Pin, full screen): docked or undocked, for every website, like conversations'. On this device. */
  siteTitleBar: SidebarMode;
  setSiteTitleBar: (mode: SidebarMode) => void;
  workspace: Workspace;
  modal: Modal | null;
  perspective: Perspective | null;
  /** Full screen: a website fills the window, W4's sidebar and header hide. */
  immersive: boolean;
  toasts: Toast[];
  focused: boolean;
  go: (view: View) => void;
  setLayout: (roomId: string, layout: Layout) => void;
  /** Shows an app in the side panel (as a tab; it leaves the conversation if it was inline there). */
  openAppIn: (roomId: string, appEventId: string | null, layout?: Layout) => void;
  closeAppTab: (roomId: string, appEventId: string) => void;
  /** Moves an app from the side panel into the conversation. */
  moveAppInline: (roomId: string, appEventId: string) => void;
  /** Placements from your other devices (core/continuity). */
  replaceAppPlaces: (places: Record<string, AppPlace>) => void;
  setSidebarMode: (mode: SidebarMode) => void;
  showThread: (roomId: string, rootId: string | null) => void;
  set: (patch: Partial<Pick<UiState, "paletteOpen" | "launcherOpen" | "switcherOpen" | "permissionsOpen" | "workspace" | "modal" | "focused" | "perspective" | "immersive">>) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

let toastId = 1;

export const useUi = create<UiState>((set, get) => ({
  view: { type: "home" },
  layoutByRoom: {},
  openApp: {},
  appTabs: {},
  appPlaces: parsePlaces(localStorage.getItem(PLACES_KEY)),
  openThread: {},
  paletteOpen: false,
  launcherOpen: false,
  switcherOpen: false,
  permissionsOpen: false,
  sidebarMode: localStorage.getItem(SIDEBAR_MODE_KEY) === "undocked" ? "undocked" : "docked",
  addressBar: localStorage.getItem(ADDRESS_BAR_KEY) !== "hidden",
  titleBar: localStorage.getItem(TITLE_BAR_KEY) === "undocked" ? "undocked" : "docked",
  siteTitleBar: localStorage.getItem(SITE_TITLE_BAR_KEY) === "undocked" ? "undocked" : "docked",
  // The profile this device opened last (core/profiles.ts writes it).
  workspace: localStorage.getItem("w4.profile") || "personal",
  modal: null,
  perspective: null,
  immersive: false,
  toasts: [],
  focused: true,
  go: (view) => set({ view, paletteOpen: false, launcherOpen: false, switcherOpen: false }),
  setLayout: (roomId, layout) => set((s) => ({ layoutByRoom: { ...s.layoutByRoom, [roomId]: layout } })),
  openAppIn: (roomId, appEventId, layout) =>
    set((s) => ({
      openApp: { ...s.openApp, [roomId]: appEventId },
      ...(appEventId && {
        appTabs: { ...s.appTabs, [roomId]: openTab(s.appTabs[roomId] ?? [], appEventId) },
        appPlaces: s.appPlaces[appEventId] === "panel" ? s.appPlaces : savePlaces(withPlace(s.appPlaces, appEventId, "panel")),
      }),
      layoutByRoom: {
        ...s.layoutByRoom,
        [roomId]: appEventId ? (layout ?? (s.layoutByRoom[roomId] === "app" ? "app" : "split")) : "chat",
      },
    })),
  closeAppTab: (roomId, appEventId) =>
    set((s) => {
      const next = closeTab(s.appTabs[roomId] ?? [], s.openApp[roomId] ?? null, appEventId);
      return {
        appTabs: { ...s.appTabs, [roomId]: next.tabs },
        openApp: { ...s.openApp, [roomId]: next.active },
        ...(!next.active && { layoutByRoom: { ...s.layoutByRoom, [roomId]: "chat" as Layout } }),
      };
    }),
  replaceAppPlaces: (places) => set({ appPlaces: savePlaces(places) }),
  setSidebarMode: (mode) => {
    localStorage.setItem(SIDEBAR_MODE_KEY, mode);
    set({ sidebarMode: mode });
  },
  setAddressBar: (shown) => {
    localStorage.setItem(ADDRESS_BAR_KEY, shown ? "shown" : "hidden");
    set({ addressBar: shown });
  },
  setTitleBar: (mode) => {
    localStorage.setItem(TITLE_BAR_KEY, mode);
    set({ titleBar: mode });
  },
  setSiteTitleBar: (mode) => {
    localStorage.setItem(SITE_TITLE_BAR_KEY, mode);
    set({ siteTitleBar: mode });
  },
  moveAppInline: (roomId, appEventId) => {
    set((s) => ({ appPlaces: savePlaces(withPlace(s.appPlaces, appEventId, "inline")) }));
    get().closeAppTab(roomId, appEventId);
  },
  showThread: (roomId, rootId) => set((s) => ({ openThread: { ...s.openThread, [roomId]: rootId }, permissionsOpen: rootId ? false : s.permissionsOpen })),
  set: (patch) => set(patch),
  toast: (text, tone = "info") => {
    const id = toastId++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => get().dismissToast(id), tone === "error" ? 6000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** The conversation you're in (what read receipts, read markers and the sidebar highlight follow). */
export function activeRoomId(view: View): string | null {
  return view.type === "room" ? view.roomId : null;
}

/** The room whose timeline a view shows: a conversation, or one of its apps on its own (its card and state live there). */
export function timelineRoomId(view: View): string | null {
  return view.type === "room" || view.type === "app" ? view.roomId : null;
}
