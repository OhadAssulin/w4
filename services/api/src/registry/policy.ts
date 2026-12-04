// Whom an agent may talk to. Decisions are pure (unit tested); the DB-backed
// checks below feed them facts. Two entry points:
//  - outreach: an agent asks before contacting someone for a person
//  - invites:  the homeserver asks before any invite involving an agent
import {
  agentIdFromMxid,
  isAgentMxid,
  isEntitled,
  isPaid,
  priceLabel,
  type AgentManifest,
  type AgentPermissions,
  type InvitePolicyDecision,
  type OutreachTarget,
} from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { areFriends } from "../social/friends-repo.js";
import { agentMxid, type AgentRow } from "./repo.js";
import { installOfUser, type InstallRow } from "./installs-repo.js";

const AGENT_ID = /^[a-z0-9][a-z0-9-]{1,38}$/;

export type Classified =
  | { kind: "person"; target: string }
  | { kind: "agent"; target: string; agentId: string }
  | { kind: "group"; target: string };

/** "@maya:w4.local" → person, "@agent-noa:…" or "noa" → agent, "!room…" → group. */
export function classifyTarget(raw: string, serverName: string): Classified | null {
  const t = raw.trim();
  if (t.startsWith("!")) return { kind: "group", target: t };
  if (isAgentMxid(t)) {
    const agentId = agentIdFromMxid(t);
    return agentId ? { kind: "agent", target: t, agentId } : null;
  }
  if (/^@[^:\s]+:\S+$/.test(t)) return { kind: "person", target: t };
  if (AGENT_ID.test(t)) return { kind: "agent", target: agentMxid(t, serverName), agentId: t };
  return null;
}

export interface Facts {
  agentName: string;
  ownerName: string;
  /** The person target is one of the owner's friends. */
  isFriend?: boolean;
  /** The agent target exists in the store. */
  agentExists?: boolean;
  /** The target is the agent itself. */
  isSelf?: boolean;
}

/** One target, against the owner's permissions. */
export function decideTarget(perm: AgentPermissions, c: Classified, f: Facts): OutreachTarget {
  const no = (reason: string): OutreachTarget => ({ target: c.target, kind: c.kind, allowed: false, reason });
  const yes: OutreachTarget = { target: c.target, kind: c.kind, allowed: true };
  if (c.kind === "person") {
    const p = perm.people;
    if (p.mode === "none") return no(`${f.ownerName} hasn't let ${f.agentName} contact people for them.`);
    if (p.allow.includes(c.target)) return yes;
    if (p.mode === "contacts") return f.isFriend ? yes : no(`${f.agentName} may only contact ${f.ownerName}'s contacts.`);
    return no(`${f.ownerName} hasn't added this person to ${f.agentName}'s list.`);
  }
  if (c.kind === "agent") {
    if (f.isSelf) return no("An agent can't reach out to itself.");
    if (!f.agentExists) return no("There's no agent with that id.");
    const a = perm.agents;
    if (a.mode === "none") return no(`${f.ownerName} hasn't let ${f.agentName} talk to other agents.`);
    if (a.mode === "any" || a.allow.includes(c.agentId)) return yes;
    return no(`${f.ownerName} hasn't added this agent to ${f.agentName}'s list.`);
  }
  const g = perm.groups;
  if (g.mode === "none") return no(`${f.ownerName} hasn't let ${f.agentName} post in groups for them.`);
  if (g.mode === "all" || g.allow.includes(c.target)) return yes;
  return no(`${f.ownerName} hasn't added this group to ${f.agentName}'s list.`);
}

export async function factsFor(sql: Queryable, c: Classified, base: { agent: AgentRow; owner: InstallRow }): Promise<Facts> {
  const facts: Facts = { agentName: base.agent.manifest.name, ownerName: base.owner.display_name || "This person" };
  if (c.kind === "person") {
    const rows = await sql<{ id: string }[]>`select id from accounts where user_id = ${c.target}`;
    facts.isFriend = rows[0] ? await areFriends(sql, base.owner.account_id, rows[0].id) : false;
  } else if (c.kind === "agent") {
    facts.isSelf = c.agentId === base.agent.id;
    const rows = await sql<{ id: string }[]>`select id from agents where id = ${c.agentId} and deleted_at is null`;
    facts.agentExists = rows.length > 0;
  }
  return facts;
}

// ---------- The homeserver's question: may this invite go through? ----------

interface InviteFacts {
  inviter: string;
  invitee: string;
  serverName: string;
}

const allow: InvitePolicyDecision = { allow: true };
const deny = (reason: string): InvitePolicyDecision => ({ allow: false, reason });

async function agentRowFor(sql: Queryable, mxid: string, serverName: string): Promise<{ id: string; manifest: AgentManifest; owner_user_id: string | null } | null> {
  const id = agentIdFromMxid(mxid);
  if (!id || mxid !== agentMxid(id, serverName)) return null;
  const rows = await sql<{ id: string; manifest: AgentManifest; owner_user_id: string | null }[]>`
    select a.id, a.manifest, o.user_id as owner_user_id
    from agents a left join accounts o on o.id = a.owner_id where a.id = ${id} and a.deleted_at is null`;
  return rows[0] ?? null;
}

/** An agent inviting someone: its own people, its developer, or a live outreach grant. */
async function agentInvites(sql: Queryable, f: InviteFacts): Promise<InvitePolicyDecision> {
  const agent = await agentRowFor(sql, f.inviter, f.serverName);
  if (!agent) return deny("Unknown agent.");
  if (agent.owner_user_id === f.invitee) return allow;
  if (!isAgentMxid(f.invitee)) {
    const own = await installOfUser(sql, agent.id, f.invitee);
    if (own && isEntitled(own.status)) return allow;
  }
  const grants = await sql<{ id: string }[]>`
    select id from agent_outreach_grants
    where agent_id = ${agent.id} and target = ${f.invitee} and expires_at > now() limit 1`;
  if (grants.length) return allow;
  return deny(`${agent.manifest.name} needs permission to contact them. The person it works for can allow it under My agents.`);
}

/** A person inviting an agent: private agents only by their developer, paid ones only once added. */
async function personInvitesAgent(sql: Queryable, f: InviteFacts): Promise<InvitePolicyDecision> {
  const agent = await agentRowFor(sql, f.invitee, f.serverName);
  if (!agent) return allow; // not ours to judge (e.g. a retired id); the homeserver decides
  if (agent.owner_user_id === f.inviter) return allow;
  if (agent.manifest.visibility === "private") return deny(`${agent.manifest.name} is private to its developer.`);
  if (!isPaid(agent.manifest.pricing)) return allow;
  const install = await installOfUser(sql, agent.id, f.inviter);
  if (install && isEntitled(install.status)) return allow;
  return deny(`${agent.manifest.name} costs ${priceLabel(agent.manifest.pricing)}. Add it from the Agent Store first.`);
}

export async function invitePolicy(sql: Queryable, f: InviteFacts): Promise<InvitePolicyDecision> {
  const local = (mxid: string) => mxid.endsWith(`:${f.serverName}`);
  if (isAgentMxid(f.inviter) && local(f.inviter)) return agentInvites(sql, f);
  if (isAgentMxid(f.invitee) && local(f.invitee)) return personInvitesAgent(sql, f);
  return allow;
}
