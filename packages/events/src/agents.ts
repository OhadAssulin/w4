// Agent and capability manifests: the Agent Store's data model.
//
// One schema, four ways to build an agent (pick the easiest that fits):
//  1. hosted  — no code: a system prompt + model + MCP servers. W4 runs it.
//  2. webhook — any language: W4 POSTs conversation turns to your URL,
//               you answer with messages and apps (JSON). W4 holds the keys.
//  3. sdk     — full control: run @w4/agent-sdk anywhere. Your process holds
//               its own encryption keys, so not even W4 can read its rooms.
//  4. mcp     — your agent is an MCP client (Claude Code, Cursor, …) and
//               joins conversations through the W4 MCP server.
import { z } from "zod";
import { AgentPicture, ConfigField, FREE_PRICING, MAX_CONFIG_FIELDS, MAX_PICTURES, MAX_SCREENSHOTS, Pricing, Screenshot } from "./store.js";

export const AgentScope = z.enum([
  "read_conversation", // decrypt and read rooms it's invited to
  "post_messages",
  "post_apps",
  "request_approvals",
  "spend", // record spends under an approved mandate
]);
export type AgentScope = z.infer<typeof AgentScope>;

/**
 * How a hosted agent runs one of its abilities (private, like its system prompt):
 * its own few lines, how much of the conversation it reads, and the model.
 */
export const HostedAbility = z.object({
  /** What to do when someone invokes it, on top of the ability's description. */
  instructions: z.string().max(2000).optional(),
  /** Messages of the conversation it reads (default 10). */
  history: z.number().int().min(0).max(80).optional(),
  /** "provider:model" for this ability's turns (default: the agent's model). */
  model: z.string().max(100).optional(),
});
export type HostedAbility = z.infer<typeof HostedAbility>;

export const HostedRuntime = z.object({
  type: z.literal("hosted"),
  /** "provider:model", e.g. "anthropic:claude-opus-5-5". Defaults to the platform default. */
  model: z.string().optional(),
  systemPrompt: z.string(),
  /** Capability ids from the registry (each is an MCP server). */
  capabilities: z.array(z.string()).default([]),
  /** Let the agent generate interactive apps on the fly. */
  generativeApps: z.boolean().default(true),
  /** Per-ability turns, by ability name (the abilities themselves are the listing's `abilities`). */
  abilities: z.record(z.string().max(24), HostedAbility).default({}),
});

export const WebhookRuntime = z.object({
  type: z.literal("webhook"),
  url: z.string().url(),
  /** Requests are signed: X-W4-Signature = hex(HMAC-SHA256(secret, body)). */
  secretHint: z.string().optional(),
});

export const SdkRuntime = z.object({ type: z.literal("sdk") });
export const McpClientRuntime = z.object({ type: z.literal("mcp") });

export const AgentRuntime = z.discriminatedUnion("type", [HostedRuntime, WebhookRuntime, SdkRuntime, McpClientRuntime]);
export type AgentRuntime = z.infer<typeof AgentRuntime>;

/**
 * Things an agent can do when people ask, declared when it registers.
 * convert_to_ui: turn one of its messages into an inline UI (message menu → "Convert to inline UI").
 */
export const AgentFeature = z.enum(["convert_to_ui"]);
export type AgentFeature = z.infer<typeof AgentFeature>;

/** An Agent Store id (agents and capabilities): a URL-safe slug, "noa", "acme-travel". */
export const AGENT_ID_RE = /^[a-z0-9][a-z0-9-]{1,38}$/;

/** An ability's name: what people type after the colon ("@Noa:shortlist"). */
export const ABILITY_NAME_RE = /^[a-z][a-z0-9-]{0,23}$/;
export const MAX_ABILITIES = 12;

/**
 * Something the agent is good at, offered in the @ menu as "@Noa:shortlist". Picking it
 * tells the agent the job before it reads anything, so it can answer on a turn built for it.
 */
export const AgentAbility = z.object({
  name: z.string().regex(ABILITY_NAME_RE, "lowercase letters, digits and dashes, starting with a letter (up to 24)"),
  /** One line in the @ menu: "Shortlist 3–5 options with a pick". */
  description: z.string().trim().min(1).max(100),
  /** Ghost text after picking it: what to write next ("what, budget, where"). */
  hint: z.string().trim().max(60).optional(),
  /**
   * What using it costs; none: free. Free abilities are on for everyone unless they
   * turn them off; a paid one is on once someone accepts its price (Agent Store → Abilities).
   */
  pricing: Pricing.refine((p) => p.type !== "sample", "an ability is free or has a price").refine(
    (p) => !["one_time", "subscription", "usage"].includes(p.type) || (p.amount ?? 0) > 0,
    "a paid ability needs an amount",
  ).optional(),
});
export type AgentAbility = z.infer<typeof AgentAbility>;

/** An agent's whole list of abilities: unique names, at most MAX_ABILITIES. */
export const AgentAbilities = z
  .array(AgentAbility)
  .max(MAX_ABILITIES)
  .refine((list) => new Set(list.map((a) => a.name)).size === list.length, "ability names must be unique");

/** PUT /agent-api/abilities body: the running agent publishes its abilities (replacing the list). */
export const PublishAbilities = z.object({ abilities: AgentAbilities });
export type PublishAbilities = z.infer<typeof PublishAbilities>;

/** GET and PUT /agent-api/abilities response. */
export const PublishedAbilities = z.object({ abilities: z.array(AgentAbility), updatedAt: z.string() });
export type PublishedAbilities = z.infer<typeof PublishedAbilities>;

export const AgentManifest = z.object({
  /** URL-safe slug, unique in the registry: "noa", "acme-travel". */
  id: z.string().regex(AGENT_ID_RE),
  name: z.string().min(1).max(40),
  /** One line for store cards. */
  tagline: z.string().max(140),
  description: z.string().default(""),
  /** Emoji or https/mxc URL. */
  avatar: z.string().default("🤖"),
  /** Accent colour for the avatar tile (hex). */
  color: z.string().default("#ece7f3"),
  category: z.enum(["personal", "work", "community", "shopping", "research", "planning", "developer"]).default("personal"),
  publisher: z.object({ name: z.string(), verified: z.boolean().default(false) }),
  runtime: AgentRuntime,
  scopes: z.array(AgentScope).default(["read_conversation", "post_messages", "post_apps"]),
  defaultMode: z.enum(["mention", "active"]).default("mention"),
  pricing: Pricing.default(FREE_PRICING),
  /** Shown as suggestion chips when the agent joins. */
  starterPrompts: z.array(z.string()).default([]),
  /** Profile pictures it offers; the first is its default face (else `avatar`). */
  pictures: z.array(AgentPicture).max(MAX_PICTURES).default([]),
  /** Pictures of conversations it has and apps it builds, for the store. */
  screenshots: z.array(Screenshot).max(MAX_SCREENSHOTS).default([]),
  /** Settings people fill in when they add it. The agent reads them via GET /agent-api/installs. */
  config: z.array(ConfigField).max(MAX_CONFIG_FIELDS).default([]),
  /** Anyone may invite it (public) or only its owner (private). */
  visibility: z.enum(["public", "private"]).default("public"),
  /**
   * Names to offer when someone adds it (the first is the default). Its `name`
   * says what it is ("Artist"); the person who adds it names their own ("Leo").
   */
  suggestedNames: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  /** What it can do when people ask (e.g. "convert_to_ui"). */
  features: z.array(AgentFeature).default([]),
  /** Abilities offered in the @ menu ("@Noa:shortlist"). The running agent can publish them itself (PUT /agent-api/abilities). */
  abilities: AgentAbilities.default([]),
});
export type AgentManifest = z.infer<typeof AgentManifest>;

/** A registered agent as returned by the API. */
export const AgentRecord = AgentManifest.extend({
  /** Matrix user id of the agent, e.g. "@agent-noa:w4.local". */
  mxid: z.string(),
  ownerId: z.string().nullable(),
  firstParty: z.boolean(),
  installs: z.number().int().default(0),
  createdAt: z.string(),
});
export type AgentRecord = z.infer<typeof AgentRecord>;

/** A capability = an MCP server an agent can be given in a conversation. */
export const CapabilityManifest = z.object({
  id: z.string().regex(AGENT_ID_RE),
  name: z.string(),
  tagline: z.string(),
  icon: z.string().default("puzzle"),
  /** Streamable HTTP MCP endpoint. "builtin:<name>" for capabilities W4 ships. */
  mcpUrl: z.string(),
  /** Optional headers the gateway sends (e.g. an API key the publisher issued). */
  headers: z.record(z.string(), z.string()).default({}),
  publisher: z.object({ name: z.string(), verified: z.boolean().default(false) }),
  pricing: Pricing.default(FREE_PRICING),
  /** Agents this capability is suggested for. */
  suggestedFor: z.array(z.string()).default([]),
});
export type CapabilityManifest = z.infer<typeof CapabilityManifest>;

/** Credentials returned once when a developer registers an sdk/mcp agent. */
export const AgentCredentials = z.object({
  agentId: z.string(),
  mxid: z.string(),
  homeserverUrl: z.string(),
  /** Long-lived token the SDK exchanges for a Matrix login. Shown once. */
  agentToken: z.string(),
  /** Webhook signing secret (webhook agents only). Shown once. */
  webhookSecret: z.string().optional(),
});
export type AgentCredentials = z.infer<typeof AgentCredentials>;

/** Matrix localpart for an agent id. Agents live in their own namespace. */
export const agentLocalpart = (agentId: string) => `agent-${agentId}`;
export const isAgentMxid = (mxid: string) => /^@agent-[a-z0-9-]+:/.test(mxid);
export const agentIdFromMxid = (mxid: string) => mxid.match(/^@agent-([a-z0-9-]+):/)?.[1] ?? null;
/** An agent's Matrix user id on this homeserver. */
export const agentMxid = (agentId: string, serverName: string) => `@${agentLocalpart(agentId)}:${serverName}`;
/** The agent id when `mxid` is an agent of this homeserver (`@agent-<id>:<serverName>` exactly), else null. */
export function localAgentId(mxid: string, serverName: string): string | null {
  const id = agentIdFromMxid(mxid);
  return id && mxid === agentMxid(id, serverName) ? id : null;
}

// ---------- Live agent activity ----------

/** What an agent is doing right now, shown in the conversation's typing bubble. */
export const AgentActivity = z.object({
  /** Short, human label: "Searching the web", "Building a shortlist". Empty = done. */
  label: z.string().max(80),
  /** Optional detail: the query, the app's name… */
  detail: z.string().max(200).optional(),
  /** Machine name of the tool, if any ("web_search"). */
  tool: z.string().max(64).optional(),
  /** Sender clock (ms). Clients drop stale activity. */
  ts: z.number(),
});
export type AgentActivity = z.infer<typeof AgentActivity>;

/** To-device content: the encrypted activity for one room. */
export const AgentActivityEnvelope = z.object({
  room_id: z.string().max(255),
  /** An m.room.encrypted content (m.megolm.v1.aes-sha2) whose plaintext type is W4.ACTIVITY. */
  encrypted: z.record(z.string(), z.unknown()),
});
export type AgentActivityEnvelope = z.infer<typeof AgentActivityEnvelope>;
