// Ids owned by the platform. Third parties can never register these.
/** Agents W4 used to run itself (retired): their ids are never handed to anyone else. */
export const FIRST_PARTY_AGENT_IDS = ["scout", "glory", "quantum-analyst", "cartwise", "counsel", "relay", "tempo"] as const;
export const FIRST_PARTY_CAPABILITY_IDS = ["price-history", "web-research", "calendar-planner", "markets"] as const;

/** Other agent/capability ids nobody may register. */
export const RESERVED_REGISTRY_IDS = new Set<string>([
  ...FIRST_PARTY_AGENT_IDS,
  ...FIRST_PARTY_CAPABILITY_IDS,
  "web4", "w4", "admin", "administrator", "system", "support", "help", "official", "staff", "security",
  "moderator", "root", "api", "internal", "gateway", "store", "registry", "matrix", "synapse", "bot",
  "agent", "agents", "test", "null", "undefined", "quantum", "builtin",
]);
