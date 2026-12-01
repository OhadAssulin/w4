// Agent credentials: long-lived agent tokens (stored as sha256) and webhook
// signing secrets (sealed with AES-256-GCM: the gateway needs them back to sign).
import type { AgentCredentials } from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { randomToken, sha256Hex, type SecretBox } from "../lib/crypto.js";
import { agentMxid } from "./repo.js";

export const AGENT_TOKEN = /^w4at_[A-Za-z0-9_-]{43}$/;

export const newAgentToken = () => `w4at_${randomToken(32)}`;
export const newWebhookSecret = () => `w4wh_${randomToken(32)}`;
export const hashAgentToken = (token: string) => sha256Hex(token);

/** Context bound into the sealed secret, so it can't be moved to another agent. */
const secretContext = (agentId: string) => `agent:${agentId}:webhook`;

export const sealWebhookSecret = (box: SecretBox, agentId: string, secret: string) =>
  box.seal(secret, secretContext(agentId));

export const openWebhookSecret = (box: SecretBox, agentId: string, sealed: string) =>
  box.open(sealed, secretContext(agentId));

/**
 * Issues a fresh agent token (replacing any previous one) and, for webhook
 * agents, a fresh signing secret. Returns the credentials to show once.
 */
export async function issueCredentials(
  sql: Queryable,
  box: SecretBox,
  agent: { id: string; runtimeType: string },
  env: { serverName: string; homeserverUrl: string },
): Promise<AgentCredentials> {
  const agentToken = newAgentToken();
  await sql`
    insert into agent_credentials (agent_id, token_hash) values (${agent.id}, ${hashAgentToken(agentToken)})
    on conflict (agent_id) do update set token_hash = excluded.token_hash, created_at = now()`;
  let webhookSecret: string | undefined;
  if (agent.runtimeType === "webhook") {
    webhookSecret = newWebhookSecret();
    await sql`
      update agents set webhook_secret_enc = ${sealWebhookSecret(box, agent.id, webhookSecret)}, updated_at = now()
      where id = ${agent.id}`;
  }
  return {
    agentId: agent.id,
    mxid: agentMxid(agent.id, env.serverName),
    homeserverUrl: env.homeserverUrl,
    agentToken,
    ...(webhookSecret ? { webhookSecret } : {}),
  };
}
