// Shapes of the internal (gateway <-> API) endpoints. Never exposed publicly.
import { z } from "zod";
import { AgentRecord, CapabilityManifest } from "./agents.js";

/** GET /internal/agents: a full agent record plus its decrypted webhook secret. */
export const InternalAgent = AgentRecord.extend({
  /** Raw signing secret, webhook agents only. */
  webhookSecret: z.string().optional(),
});
export type InternalAgent = z.infer<typeof InternalAgent>;

/** GET /internal/capabilities: full manifests, including publisher headers. */
export const InternalCapability = CapabilityManifest;
export type InternalCapability = z.infer<typeof InternalCapability>;

/** POST /internal/agents/:id/login and POST /agent-auth/login. */
export const AgentLoginResult = z.object({
  matrixLoginToken: z.string(),
  homeserverUrl: z.string(),
  mxid: z.string(),
});
export type AgentLoginResult = z.infer<typeof AgentLoginResult>;
