// Test doubles: an in-memory room that records what the agent does.
import { TEMPLATES } from "@w4/app-kit";
import { prepareApp, type AppInput, type AppStateSnapshot, type HistoryEntry, type RoomHandle, type RoomInfo } from "@w4/agent-sdk";
import { FREE_PRICING, type InternalAgent } from "@w4/events";

export interface Recorded {
  replies: { text: string; suggestions?: unknown[] }[];
  apps: { input: AppInput; title: string }[];
  updates: { appEventId: string; patch: Record<string, unknown> }[];
  /** Live activity labels, in order ("" = cleared). */
  activity: { label: string; detail?: string; tool?: string }[];
}

export function fakeRoom(opts: { history?: HistoryEntry[]; room?: Partial<RoomInfo>; apps?: AppStateSnapshot[] } = {}) {
  const rec: Recorded = { replies: [], apps: [], updates: [], activity: [] };
  const room: RoomInfo = {
    id: "!room:w4.local",
    name: "My next guitar",
    isDirect: true,
    isEncrypted: true,
    layout: null,
    canEditLayout: false,
    members: [
      { userId: "@maya:w4.local", displayName: "Maya", isAgent: false },
      { userId: "@agent-scout:w4.local", displayName: "Scout", isAgent: true },
    ],
    capabilities: [],
    ...opts.room,
  };
  const apps = opts.apps ?? [];
  const handle = {
    roomId: room.id,
    me: "@agent-scout:w4.local",
    info: async () => room,
    history: async () => opts.history ?? [],
    openApps: () => apps,
    getAppState: async (id: string) => apps.find((a) => a.appEventId === id) ?? null,
    mandates: async () => [],
    participants: async () => room.members,
    reply: async (text: string, o: { suggestions?: unknown[] } = {}) => {
      rec.replies.push({ text, suggestions: o.suggestions });
      return `$reply${rec.replies.length}`;
    },
    edit: async () => "$edit",
    streamReply: () => ({ update: () => undefined, finish: async (text: string, o: { suggestions?: unknown[] } = {}) => handle.reply(text, o), id: null }),
    sendApp: async (input: AppInput) => {
      // Real validation: the same code path the SDK uses before posting.
      const prepared = prepareApp(input, "@agent-scout:w4.local", room.members);
      rec.apps.push({ input, title: prepared.card.title });
      return { eventId: `$app${rec.apps.length}`, instanceId: prepared.card.instanceId, title: prepared.card.title };
    },
    updateApp: async (appEventId: string, patch: Record<string, unknown>) => {
      rec.updates.push({ appEventId, patch });
      return { appEventId, roomId: room.id, version: 2, state: patch, updatedAt: Date.now() };
    },
    withTyping: async <T>(fn: () => Promise<T>) => fn(),
    activity: (label: string, o: { detail?: string; tool?: string } = {}) => void rec.activity.push({ label, ...o }),
  };
  return { handle: handle as unknown as RoomHandle, rec, room };
}

export const scoutRecord = (over: Partial<InternalAgent> = {}): InternalAgent => ({
  id: "scout",
  mxid: "@agent-scout:w4.local",
  name: "Scout",
  tagline: "Your personal agent",
  description: "",
  avatar: "🧭",
  color: "#e7eef8",
  category: "personal",
  publisher: { name: "W4", verified: true },
  runtime: { type: "hosted", systemPrompt: "You are Scout.", capabilities: ["price-history", "web-research"], generativeApps: true },
  scopes: ["read_conversation", "post_messages", "post_apps"],
  defaultMode: "mention",
  pricing: FREE_PRICING,
  starterPrompts: [],
  pictures: [],
  screenshots: [],
  config: [],
  visibility: "public",
  features: [],
  suggestedNames: [],
  ownerId: null,
  firstParty: true,
  installs: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

export const msg = (sender: string, senderName: string, body: string, ts = Date.now()): HistoryEntry => ({
  eventId: `$${ts}`,
  sender,
  senderName,
  isAgent: sender.startsWith("@agent-"),
  isMe: sender === "@agent-scout:w4.local",
  ts,
  kind: "text",
  body,
});

export const shortlistExample = TEMPLATES.shortlist.example;
