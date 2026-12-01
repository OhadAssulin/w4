// Handle rules beyond the ProfileUpdate regex: reserved words and shape.
import { FIRST_PARTY_AGENT_IDS } from "../seed/ids.js";

/** Names people could use to impersonate staff, the platform or its agents. */
export const RESERVED_HANDLES = new Set([
  "admin", "administrator", "root", "system", "sysadmin", "support", "help", "helpdesk", "info", "contact",
  "web4", "w4", "web_4", "official", "team", "staff", "moderator", "mod", "mods", "security", "safety",
  "trust", "abuse", "privacy", "legal", "billing", "payments", "postmaster", "hostmaster", "webmaster",
  "noreply", "no_reply", "no.reply", "mailer", "daemon", "api", "www", "mail", "app", "apps", "store",
  "agent", "agents", "bot", "bots", "matrix", "synapse", "server", "everyone", "here", "channel", "me",
  "you", "null", "undefined", "anonymous", "unknown", "test", "settings", "account", "accounts", "login",
  "signin", "signup", "register", "invite", "invites", "news", "status", "verify", "verified",
  "quantum", "quantumanalyst", "quantum_analyst", "quantum.analyst",
]);

export function handleProblem(handle: string): string | null {
  if (handle.startsWith(".") || handle.endsWith(".") || handle.includes("..")) {
    return "Handles can't start or end with a dot, or have two dots in a row.";
  }
  const bare = handle.replace(/[._]/g, "");
  if (
    RESERVED_HANDLES.has(handle) ||
    RESERVED_HANDLES.has(bare) ||
    FIRST_PARTY_AGENT_IDS.some((id) => bare === id.replace(/-/g, "")) ||
    /^(agent|web4|w4)([._]|$)/.test(handle)
  ) {
    return "That handle is reserved.";
  }
  return null;
}
