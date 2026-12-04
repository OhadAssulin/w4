// Room presentation, agent participation and per-user sidebar data.
import { z } from "zod";
import { WORKSPACES } from "./types.js";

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
});
export type RoomMeta = z.infer<typeof RoomMeta>;

/** w4.agent.mode state (state_key = agent mxid). */
export const AgentMode = z.object({
  /**
   * mention: only replies when @mentioned or replied to (default in groups).
   * active:  follows the whole conversation and chimes in when useful.
   * direct:  1:1 conversation, replies to everything.
   */
  mode: z.enum(["mention", "active", "direct"]).default("mention"),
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

/** w4.sidebar account data: the user's own organisation of conversations. */
export const Sidebar = z.object({
  pinned: z.array(z.string()).default([]),
  /** room id → workspace. Rooms without an entry live in "personal". */
  workspaces: z.record(z.string(), z.enum(WORKSPACES)).default({}),
  /** Rooms the user archived from Recent. */
  archived: z.array(z.string()).default([]),
  /** Rooms whose new messages don't notify (on every device). */
  muted: z.array(z.string()).default([]),
});
export type Sidebar = z.infer<typeof Sidebar>;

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
  "w4.suggestions": z.array(Suggestion).optional(),
  "w4.agent": z.boolean().optional(),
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
