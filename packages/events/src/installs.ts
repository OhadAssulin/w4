// An agent someone added: what they pay, the settings they chose for it and
// whom it may talk to for them. People manage it in the Agent Store's
// "My agents" tab; the agent reads it through the API (/agent-api/*).
import { z } from "zod";
import { AGENT_ID_RE, type AgentAbility } from "./agents.js";
import { AgentPersona } from "./rooms.js";
import { BillingPeriod, ConfigValue, isPaid, priceLabel, PricingType } from "./store.js";

// ---------- Permissions ----------

/**
 * Whom the agent may contact on your behalf, beyond the conversations you
 * add it to (in those, everyone there can talk to it).
 *  people: none | selected (the people in `allow`) | contacts (any of your friends)
 *  groups: none | selected (the groups in `allow`) | all (any group you share with it)
 *  agents: none | selected (the agent ids in `allow`) | any
 */
export const PeoplePermission = z.object({
  mode: z.enum(["none", "selected", "contacts"]).default("none"),
  /** Matrix user ids. */
  allow: z.array(z.string().max(255)).max(200).default([]),
});
export const GroupsPermission = z.object({
  mode: z.enum(["none", "selected", "all"]).default("none"),
  /** Room ids. */
  allow: z.array(z.string().max(255)).max(200).default([]),
});
export const AgentsPermission = z.object({
  mode: z.enum(["none", "selected", "any"]).default("none"),
  /** Agent Store ids ("noa"). */
  allow: z.array(z.string().regex(AGENT_ID_RE)).max(100).default([]),
});

export const AgentPermissions = z.object({
  people: PeoplePermission.default({ mode: "none", allow: [] }),
  groups: GroupsPermission.default({ mode: "none", allow: [] }),
  agents: AgentsPermission.default({ mode: "none", allow: [] }),
});
export type AgentPermissions = z.infer<typeof AgentPermissions>;
export type AgentPermissionsInput = z.input<typeof AgentPermissions>;

export const DEFAULT_PERMISSIONS: AgentPermissions = {
  people: { mode: "none", allow: [] },
  groups: { mode: "none", allow: [] },
  agents: { mode: "none", allow: [] },
};

// ---------- Installs ----------

export const InstallStatus = z.enum(["active", "trial", "past_due", "canceled"]);
export type InstallStatus = z.infer<typeof InstallStatus>;

/** What someone agreed to pay when they added a paid agent. */
export const InstallPlan = z.object({
  type: PricingType,
  amount: z.number().int(),
  currency: z.string(),
  period: BillingPeriod.optional(),
  unit: z.string().optional(),
  label: z.string(),
  /** Payment provider ("simulated" until payments ship) and its reference. */
  provider: z.string(),
  reference: z.string(),
  acceptedAt: z.string(),
  trialEndsAt: z.string().nullable(),
  renewsAt: z.string().nullable(),
});
export type InstallPlan = z.infer<typeof InstallPlan>;

/** POST /me/agents/:id/install. Paid agents need `accept`: the exact price shown. */
export const InstallRequest = z.object({
  /** The name, gender and picture they give it when adding it. */
  persona: AgentPersona.optional(),
  accept: z
    .object({
      amount: z.number().int().min(0),
      currency: z.string(),
      period: BillingPeriod.optional(),
    })
    .optional(),
});
export type InstallRequest = z.infer<typeof InstallRequest>;

/** Your choice for one of the agent's abilities: on or off, and the price you accepted for a paid one. */
export const AbilityChoice = z.object({
  enabled: z.boolean(),
  /** A paid ability: what you accepted to pay (null: free, or not accepted). */
  plan: InstallPlan.nullable().default(null),
  /** A per-use ability: how many times you've used it. */
  uses: z.number().int().nonnegative().default(0),
});
export type AbilityChoice = z.infer<typeof AbilityChoice>;

/** Ability name → your choice. Abilities you never touched aren't in it (free: on; paid: off). */
export const AbilityChoices = z.record(z.string(), AbilityChoice);
export type AbilityChoices = z.infer<typeof AbilityChoices>;

/** PUT /me/agents/:id/abilities/:name. Turning a paid ability on needs `accept`: its exact price. */
export const AbilityToggle = z.object({
  enabled: z.boolean(),
  accept: InstallRequest.shape.accept,
});
export type AbilityToggle = z.infer<typeof AbilityToggle>;

/** Where one of an agent's abilities stands for one person. */
export interface AbilityState {
  /** It shows in their @ menu and works for them. */
  enabled: boolean;
  paid: boolean;
  /** Paid, and they haven't accepted the price yet. */
  needsPurchase: boolean;
  /** "Free", "$0.50 per use", "$2/month". */
  priceLabel: string;
}

/** Pure: an ability's state for someone, from the listing and their choice (none: they never touched it). */
export function abilityState(ability: Pick<AgentAbility, "pricing">, choice: AbilityChoice | undefined): AbilityState {
  const paid = Boolean(ability.pricing && isPaid(ability.pricing));
  const label = ability.pricing ? priceLabel(ability.pricing) : "Free";
  if (!paid) return { enabled: choice?.enabled ?? true, paid, needsPurchase: false, priceLabel: label };
  const bought = Boolean(choice?.plan);
  return { enabled: bought && (choice?.enabled ?? false), paid, needsPurchase: !bought, priceLabel: label };
}

/** GET /me/installs: one agent you added, as you see it. Secrets are never sent back. */
export const MyInstall = z.object({
  agentId: z.string(),
  status: InstallStatus,
  /** Null for free agents. */
  plan: InstallPlan.nullable(),
  settings: z.record(z.string(), ConfigValue),
  /** Secret settings that have a value (the value stays on the server). */
  secretsSet: z.array(z.string()),
  permissions: AgentPermissions,
  /** The name, gender and picture you gave it. */
  persona: AgentPersona.default({}),
  /** What you chose for its abilities (switched off, paid ones you accepted). */
  abilities: AbilityChoices.default({}),
  installedAt: z.string(),
  updatedAt: z.string(),
});
export type MyInstall = z.infer<typeof MyInstall>;

/** PUT /me/agents/:id/settings. null clears a value; keys you leave out keep theirs. */
export const SettingsPatch = z.object({
  settings: z.record(z.string(), ConfigValue.nullable()),
});
export type SettingsPatch = z.infer<typeof SettingsPatch>;

/** GET /agent-api/installs: a person who added this agent, as the agent sees it. */
export const AgentInstallation = z.object({
  userId: z.string(),
  displayName: z.string(),
  /** The name, gender and picture they gave it. */
  persona: AgentPersona.default({}),
  status: InstallStatus,
  plan: InstallPlan.nullable(),
  /** Everything they filled in, secrets included. */
  settings: z.record(z.string(), ConfigValue),
  permissions: AgentPermissions,
  /** What they chose for its abilities (switched off, paid ones they accepted). */
  abilities: AbilityChoices.default({}),
  installedAt: z.string(),
  updatedAt: z.string(),
});
export type AgentInstallation = z.infer<typeof AgentInstallation>;

/** Usable right now: active, or in a free trial. */
export const isEntitled = (status: InstallStatus) => status === "active" || status === "trial";

// ---------- Reaching out on someone's behalf ----------

/**
 * POST /agent-api/outreach: before an agent starts a conversation with
 * someone (or posts in a group) for a person, it asks. The homeserver also
 * refuses an agent's invites that no grant covers.
 */
export const OutreachRequest = z.object({
  /** The person the agent acts for (they must have added it). */
  onBehalfOf: z.string().max(255),
  people: z.array(z.string().max(255)).max(20).default([]),
  /** Agent mxids or store ids. */
  agents: z.array(z.string().max(255)).max(10).default([]),
  /** Room ids of groups to post in. */
  groups: z.array(z.string().max(255)).max(10).default([]),
});
export type OutreachRequest = z.input<typeof OutreachRequest>;

export const OutreachTarget = z.object({
  target: z.string(),
  kind: z.enum(["person", "agent", "group"]),
  allowed: z.boolean(),
  reason: z.string().optional(),
});
export type OutreachTarget = z.infer<typeof OutreachTarget>;

export const OutreachDecision = z.object({
  /** Every target was allowed. */
  allowed: z.boolean(),
  /** Covers the allowed targets' invites until expiresAt. */
  grantId: z.string().nullable(),
  expiresAt: z.string().nullable(),
  targets: z.array(OutreachTarget),
});
export type OutreachDecision = z.infer<typeof OutreachDecision>;

/** w4.delegation room state: an agent started this conversation for someone. */
export const Delegation = z.object({
  /** Agent mxid. */
  agent: z.string(),
  /** The person it acts for (also a member, so they can follow along). */
  onBehalfOf: z.string(),
  /** Their display name when it started, for people deciding on the invite. */
  onBehalfOfName: z.string().max(100).optional(),
  /** The outreach grant that allowed it. */
  grantId: z.string().optional(),
  purpose: z.string().max(200).optional(),
});
export type Delegation = z.infer<typeof Delegation>;

/** POST /internal/policy/invite: the homeserver asks before an invite goes through. */
export const InvitePolicyRequest = z.object({
  inviter: z.string().max(255),
  invitee: z.string().max(255),
  roomId: z.string().max(255),
});
export const InvitePolicyDecision = z.object({ allow: z.boolean(), reason: z.string().optional() });
export type InvitePolicyDecision = z.infer<typeof InvitePolicyDecision>;
