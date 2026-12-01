// Where the gateway learns which agents to run and how to log them in.
import type { AgentLoginResult, CapabilityManifest, InternalAgent } from "@w4/events";

export interface RegistrySource {
  readonly kind: "api" | "dev-fixtures";
  /** Hosted + webhook agents with full runtime config. */
  agents(): Promise<InternalAgent[]>;
  /** All capability manifests (including publisher headers). */
  capabilities(): Promise<CapabilityManifest[]>;
  /** Short-lived Matrix login JWT for an agent. */
  login(agentId: string): Promise<AgentLoginResult>;
}
