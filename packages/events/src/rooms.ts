// Room presentation, agent participation and per-user sidebar data.
import { z } from "zod";
import { HOME_PROFILE, W4 } from "./types.js";

/** Quick replies shown above the composer ("Ask Maya's opinion"). */
export const Suggestion = z.object({
  label: z.string(),
  /** Text sent when tapped. Defaults to the label. */
  prompt: z.string().optional(),
  /** Mention to add, e.g. a person the suggestion addresses. */
  mention: z.string().optional(),
});
export type Suggestion = z.infer<typeof Suggestion>;

/** w4.room state: how a conversation is presented. */
export const RoomMeta = z.object({
  /** Lucide icon name for the sidebar ("guitar", "plane", "users"). */
  icon: z.string().optional(),
  /** "activity" = a goal-focused conversation with an agent (W4 pinned items). */
  kind: z.enum(["dm", "group", "activity", "agent"]).default("group"),
  topic: z.string().optional(),
  /**
   * The conversation's background for everyone in it, set by a member or an
   * agent: a preset's id ("dots", "dawn"…) or a picture (mxc://). Room state
   * isn't encrypted, so the homeserver can see it. A background someone chose
   * for themselves (w4.backgrounds) wins over it.
   */
  background: z.string().min(1).max(500).optional(),
});
export type RoomMeta = z.infer<typeof RoomMeta>;

/** w4.agent.mode state (state_key = agent mxid). */
export const AgentMode = z.object({
  /**
   * mention: only replies when @mentioned or replied to (default in groups).
   * active:  follows the whole conversation and chimes in when useful.
   * owner:   reads and answers only its owner (whoever added it here).
   * direct:  1:1 conversation, replies to everything.
   */
  mode: z.enum(["mention", "active", "owner", "direct"]).default("mention"),
  /** Person who set the mode. */
  setBy: z.string().optional(),
});
export type AgentMode = z.infer<typeof AgentMode>;

/** w4.agent.capabilities state (state_key = agent mxid). */
export const AgentCapabilities = z.object({
  /** Registry capability ids granted to the agent in this room. */
  capabilities: z.array(z.string()).default([]),
  grantedBy: z.string().optional(),
});
export type AgentCapabilities = z.infer<typeof AgentCapabilities>;

/** A profile (like an Arc space or a Dia profile): you switch between them in the sidebar. */
export const SidebarProfile = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  name: z.string().trim().min(1).max(30),
  /** Shown on its button; an emoji. */
  emoji: z.string().max(16).optional(),
  /** Tints the sidebar while it's open. Hex. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6b7a99"),
});
export type SidebarProfile = z.infer<typeof SidebarProfile>;

export const DEFAULT_PROFILES: SidebarProfile[] = [
  { id: HOME_PROFILE, name: "Personal", emoji: "🏠", color: "#5b7fb8" },
  { id: "work", name: "Work", emoji: "💼", color: "#b07a3a" },
  { id: "community", name: "Community", emoji: "🌱", color: "#4f8f6a" },
];

/** Your profiles (the defaults until you change them); Personal always first. */
export function profilesOf(sidebar: { profiles?: SidebarProfile[] }): SidebarProfile[] {
  const list = sidebar.profiles?.length ? sidebar.profiles : DEFAULT_PROFILES;
  const home = list.find((p) => p.id === HOME_PROFILE) ?? DEFAULT_PROFILES[0]!;
  return [home, ...list.filter((p) => p.id !== HOME_PROFILE)];
}

/** Which profile a room is in: its entry if that profile still exists, else Personal. */
export function profileOfRoom(sidebar: { profiles?: SidebarProfile[]; workspaces: Record<string, string> }, roomId: string): string {
  const id = sidebar.workspaces[roomId];
  return id && profilesOf(sidebar).some((p) => p.id === id) ? id : HOME_PROFILE;
}

/** A folder of conversations in one profile's sidebar. A conversation is in one folder at most. */
export const SidebarFolder = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  name: z.string().trim().min(1).max(40),
  /** The profile whose sidebar shows it (gone: Personal's). */
  profile: z.string().max(40).default(HOME_PROFILE),
  /** Its conversations (room ids). */
  rooms: z.array(z.string()).default([]),
  /** Shown in Pinned, at the top of the sidebar. */
  pinned: z.boolean().optional(),
  /** Its conversations by latest activity (the default), or in the order you dragged them into. */
  sort: z.enum(["recent", "manual"]).optional(),
});
export type SidebarFolder = z.infer<typeof SidebarFolder>;

/** Which profile a folder is in: its own if that profile still exists, else Personal. */
export function profileOfFolder(sidebar: { profiles?: SidebarProfile[] }, folder: Pick<SidebarFolder, "profile">): string {
  return profilesOf(sidebar).some((p) => p.id === folder.profile) ? folder.profile : HOME_PROFILE;
}

/**
 * An agent's app you made a tab of in the sidebar (from its card: "Add to sidebar"). It
 * stays until you close it; its key in Favorites', Pinned's and Recent's orders is "app:<eventId>".
 */
export const SidebarApp = z.object({
  roomId: z.string().max(255),
  /** Its card's event id. */
  eventId: z.string().max(255),
  title: z.string().max(200),
  /** A Lucide icon name (the card's). */
  icon: z.string().max(80).optional(),
  /** The profile whose sidebar shows it (gone: Personal's). */
  profile: z.string().max(40).default(HOME_PROFILE),
  openedAt: z.number().int().nonnegative(),
  /** When you last opened it (within the hour): "Delete quiet apps" goes by it. */
  lastActiveAt: z.number().int().nonnegative(),
});
export type SidebarApp = z.infer<typeof SidebarApp>;

/** w4.sidebar account data: the user's own organisation of conversations. */
export const Sidebar = z.object({
  pinned: z.array(z.string()).default([]),
  /** room id → profile id. Rooms without an entry (or whose profile is gone) live in "personal". */
  workspaces: z.record(z.string(), z.string().max(40)).default({}),
  /** Your profiles, in the order they're shown. Missing: the defaults (Personal, Work, Community). */
  profiles: z.array(SidebarProfile).max(12).optional(),
  /** Rooms the user archived from Recent. */
  archived: z.array(z.string()).default([]),
  /** Rooms whose new messages don't notify (on every device). */
  muted: z.array(z.string()).default([]),
  /** Your folders, in the order they're shown. */
  folders: z.array(SidebarFolder).max(100).default([]),
  /**
   * Recent in the order you dragged it into (room ids, "tab:<id>" for a device's open
   * websites); what isn't in it (new) shows above, by latest activity. Empty or missing:
   * all by latest activity.
   */
  recent: z.array(z.string()).max(500).optional(),
  /**
   * When you last set Recent's order (ms since epoch): a conversation with activity after
   * it goes back to the top, like a new one. Missing: the order holds every conversation.
   */
  recentAt: z.number().int().nonnegative().optional(),
  /**
   * Favorites: the icons above Pinned, up to six per profile (room ids and "site:<url>"
   * for pinned websites), in the order you set.
   */
  favorites: z.array(z.string()).max(100).optional(),
  /** Agents' apps you made tabs of, in the order you added them. */
  apps: z.array(SidebarApp).max(100).optional(),
  /**
   * Your names for sidebar tabs (only you see them): a room id, "app:<eventId>" or a
   * pinned website's "site:<url>" → the name. A chat's own name stays as it is.
   */
  titles: z.record(z.string(), z.string().max(200)).optional(),
});
export type Sidebar = z.infer<typeof Sidebar>;

/**
 * w4.backgrounds account data: room id → the background you chose for it: a
 * preset's id ("dots", "dawn"…) or your own picture (mxc://). Only you see it.
 */
export const RoomBackgrounds = z.record(z.string(), z.string().min(1).max(500));
export type RoomBackgrounds = z.infer<typeof RoomBackgrounds>;

/** In w4.backgrounds: you chose no background, even if the conversation has one for everyone. */
export const NO_BACKGROUND = "none";

/** The preset backgrounds every W4 app draws (colours, gradients, patterns), by id. */
export const BACKGROUND_PRESET_IDS = [
  "sand", "peach", "rose", "lavender", "sky", "mint", "sage", "slate",
  "dawn", "ocean", "dusk", "meadow", "dots", "grid",
] as const;

/** A background value W4 can draw: a preset's id or a picture (mxc://). */
export const isBackgroundValue = (v: string) => (BACKGROUND_PRESET_IDS as readonly string[]).includes(v) || /^mxc:\/\/[^/\s]+\/[^/\s]+$/.test(v);

/**
 * w4.privacy account data, the same on all your devices.
 * `contactsAddToGroups`: your contacts, and agents acting for them, add you to
 * groups straight away (like a messenger). Off: their invites wait in Invites
 * for you to accept, like anyone else's.
 */
export const PrivacyPrefs = z.object({
  contactsAddToGroups: z.boolean().default(true),
});
export type PrivacyPrefs = z.infer<typeof PrivacyPrefs>;

/**
 * w4.conversations account data: what happens to your conversations over time,
 * on all your devices. Missing: the defaults, with auto-delete's clock not
 * started yet (the first device to see that starts it).
 */
export const ConversationPrefs = z.object({
  /** Conversations you start go straight into Pinned. */
  autoPin: z.boolean().default(false),
  /** Chats outside Pinned and Favorites are deleted (left and forgotten) after `deleteAfterDays` without activity. */
  autoDelete: z.boolean().default(true),
  deleteAfterDays: z.number().int().min(1).max(3650).default(30),
  /** When auto-delete's clock started (ms since epoch): nothing is deleted sooner than `deleteAfterDays` after it. */
  deleteSince: z.number().int().nonnegative().optional(),
  /** Open websites that aren't pinned close after `deleteSitesAfterDays` unused (on each device). */
  autoDeleteSites: z.boolean().default(true),
  deleteSitesAfterDays: z.number().int().min(1).max(3650).default(7),
  /** When that clock started: no website closes sooner than `deleteSitesAfterDays` after it. */
  deleteSitesSince: z.number().int().nonnegative().optional(),
  /** Agents' apps in the sidebar that aren't pinned (or favorites) close after `deleteAppsAfterDays` unused. */
  autoDeleteApps: z.boolean().default(false),
  deleteAppsAfterDays: z.number().int().min(1).max(3650).default(7),
  /** When that clock started (turning it on starts it). */
  deleteAppsSince: z.number().int().nonnegative().optional(),
});
export type ConversationPrefs = z.infer<typeof ConversationPrefs>;

/** What you call someone and the picture you chose for them. Only you see it. */
export const ContactOverride = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  /** mxc:// or https:// image, or "emoji" (an agent's emoji tile instead of its picture). */
  avatar: z.string().max(500).optional(),
});
export type ContactOverride = z.infer<typeof ContactOverride>;

/** w4.contacts account data: user id → your name and picture for them. */
export const Contacts = z.record(z.string(), ContactOverride);
export type Contacts = z.infer<typeof Contacts>;

/** Message content extensions W4 adds to m.room.message. */
export const MessageExtensions = z.object({
  [W4.SUGGESTIONS_KEY]: z.array(Suggestion).optional(),
  [W4.AGENT_KEY]: z.boolean().optional(),
});

/**
 * State key for per-agent room state (w4.agent.mode, w4.agent.capabilities).
 * Matrix rejects state keys that start with "@" unless they equal the sender
 * ("You are not allowed to set others state"), so people write these events
 * under the agent's mxid without the leading "@". Readers should accept both
 * forms: an agent may still write its own state under its full mxid.
 */
export const agentStateKey = (mxid: string): string => mxid.replace(/^@/, "");

/** Agent mxid for a per-agent state key in either form. */
export const agentFromStateKey = (stateKey: string): string => (stateKey.startsWith("@") ? stateKey : `@${stateKey}`);

/** A name, gender and picture its owner chose for an agent they added. */
export const AgentGender = z.enum(["male", "female", "nonbinary"]);
export type AgentGender = z.infer<typeof AgentGender>;
export const AGENT_GENDERS: readonly AgentGender[] = AgentGender.options;

export const AgentPersona = z.object({
  /** What they call it ("Leo"); empty: the agent's type name ("Artist"). */
  name: z.string().trim().max(40).optional(),
  gender: AgentGender.optional(),
  /** https or mxc image (one of the agent's pictures, or their own). */
  avatarUrl: z.string().max(2048).regex(/^(https?|mxc):\/\//).optional(),
});
export type AgentPersona = z.infer<typeof AgentPersona>;

/**
 * w4.agent.owner state (state_key = the agent's own mxid, written by the agent):
 * whose agent it is in this room, and the name, gender and picture they gave it.
 * Trusted only when the sender is the agent it describes.
 */
export const AgentOwner = AgentPersona.extend({
  /** The person who added it here (and has it installed). */
  owner: z.string(),
  /** Its Agent Store id ("haring"). */
  agentId: z.string().optional(),
});
export type AgentOwner = z.infer<typeof AgentOwner>;

/** w4.agent.refresh (message event): its owner changed its name or picture; the agent re-reads them. */
export const AgentRefresh = z.object({ agent: z.string() });
export type AgentRefresh = z.infer<typeof AgentRefresh>;
