// Typed client for the W4 API (services/api). Bearer = Matrix access token.
import {
  AgentRecord,
  AuthProviders,
  CapabilityManifest,
  ContactMatch,
  Friend,
  FriendRequest,
  HandleCheck,
  Invite,
  LoginResult,
  Me,
  MyInstall,
  Profile,
  type AgentCredentials,
  type AgentManifest,
  type AgentPermissions,
  type ConfigValue,
  type InstallRequest, type AgentPersona, type AbilityToggle } from "@w4/events";
import type { z } from "zod";
import { bridge, config } from "./config";
import { brandName } from "./brand";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let token: string | null = null;
export function setApiToken(t: string | null): void {
  token = t;
}

const FRIENDLY: Record<number, string> = {
  400: "That doesn't look right. Check it and try again.",
  401: "Your session expired. Please sign in again.",
  403: "You don't have access to that.",
  404: "We couldn't find that.",
  409: "That's already taken.",
  429: "Too many attempts. Wait a minute and try again.",
};

async function request<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, schema?: z.ZodType<T>): Promise<T> {
  const res = await bridge.api.request({ method, path, body, token });
  if (res.status === 0) throw new ApiError(`Can't reach ${brandName()} right now. Check your connection.`, 0, "offline");
  const data: unknown = res.text ? safeJson(res.text) : null;
  if (res.status < 200 || res.status >= 300) {
    const payload = (data ?? {}) as { error?: { code?: string; message?: string } | string; message?: string };
    const err = typeof payload.error === "object" ? payload.error : { message: payload.message ?? payload.error };
    const message = res.status >= 500 ? `${brandName()} is having trouble right now. Try again in a moment.` : err?.message;
    throw new ApiError(message || FRIENDLY[res.status] || "Something went wrong.", res.status, err?.code);
  }
  if (!schema) return data as T;
  const parsed = schema.safeParse(data);
  if (!parsed.success) console.warn(`[api] ${method} ${path} returned an unexpected shape`, parsed.error.issues);
  return (parsed.success ? parsed.data : data) as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

const list = <T extends z.ZodType>(s: T) => s.array() as unknown as z.ZodType<z.infer<T>[]>;
const q = (params: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return s.toString() ? `?${s}` : "";
};

export interface RedeemResult {
  friend?: Friend;
}

export const api = {
  // Auth
  providers: () => request("GET", "/auth/providers", undefined, AuthProviders),
  emailStart: (email: string) => request<{ ok: boolean }>("POST", "/auth/email/start", { email }),
  emailDirect: (email: string) => request("POST", "/auth/email/direct", { email }, LoginResult),
  phoneStart: (phone: string) => request<{ ok: boolean }>("POST", "/auth/phone/start", { phone }),
  verifyCode: (target: string, code: string) => request("POST", "/auth/code/verify", { target, code }, LoginResult),
  exchange: (code: string) => request("POST", "/auth/exchange", { code }, LoginResult),
  oidcStartUrl: (provider: string) =>
    `${config.apiUrl}/auth/oidc/${encodeURIComponent(provider)}/start?redirect=${encodeURIComponent("w4://auth")}`,
  // Profiles
  me: () => request("GET", "/me", undefined, Me),
  updateMe: (patch: Partial<Pick<Me, "displayName" | "handle" | "avatarUrl" | "bio" | "discoverable">>) =>
    request("PATCH", "/me", patch, Me),
  /** Marks onboarding done. Retries without the room id if the API rejects it (room v12 ids). */
  onboarded: async (personalAgentRoomId: string) => {
    try {
      return await request("POST", "/me/onboarded", { personalAgentRoomId });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) return request("POST", "/me/onboarded", {});
      throw err;
    }
  },
  profile: (userId: string) => request("GET", `/profiles/${encodeURIComponent(userId)}`, undefined, Profile),
  callToken: (roomId: string) => request<{ token: string; room: string; identity: string }>("POST", "/calls/token", { roomId }),
  checkHandle: (handle: string) => request("GET", `/handles/check${q({ handle })}`, undefined, HandleCheck),
  searchUsers: (query: string) => request("GET", `/users/search${q({ q: query })}`, undefined, list(Profile)),
  /** Who an invite is from, in effect: the inviter, or the person an agent acted for (from its permission), and whether they're your contact. */
  addedBy: (inviter: string) => request<{ onBehalfOf: string | null; contact: boolean }>("GET", `/me/invites/added-by${q({ inviter })}`),
  /** Contact discovery: the pepper to hash emails and phone numbers with, then the hashes' matches (never the raw contacts). */
  contactPepper: () => request<{ pepper: string; algorithm: "sha256" }>("GET", "/contacts/pepper"),
  lookupContacts: (hashes: string[]) => request("POST", "/contacts/lookup", { hashes }, list(ContactMatch)),
  // Social
  friends: () => request("GET", "/friends", undefined, list(Friend)),
  unfriend: (userId: string) => request("DELETE", `/friends/${encodeURIComponent(userId)}`),
  setDm: (userId: string, roomId: string) => request("PUT", `/friends/${encodeURIComponent(userId)}/dm`, { roomId }),
  requests: () => request<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }>("GET", "/friends/requests"),
  sendRequest: (userId: string, message?: string) =>
    request("POST", "/friends/requests", { userId, ...(message ? { message } : {}) }, FriendRequest),
  acceptRequest: (id: string) => request("POST", `/friends/requests/${encodeURIComponent(id)}/accept`),
  declineRequest: (id: string) => request("POST", `/friends/requests/${encodeURIComponent(id)}/decline`),
  cancelRequest: (id: string) => request("POST", `/friends/requests/${encodeURIComponent(id)}/cancel`),
  blocks: () => request<Profile[] | { profile: Profile }[]>("GET", "/blocks"),
  block: (userId: string) => request("POST", "/blocks", { userId }),
  unblock: (userId: string) => request("DELETE", `/blocks/${encodeURIComponent(userId)}`),
  createInvite: (roomId?: string, roomName?: string) => request("POST", "/invites", { roomId, roomName }, Invite),
  invitePreview: (token: string) => request("GET", `/invites/${encodeURIComponent(token)}`, undefined, Invite),
  redeemInvite: (token: string) => request<RedeemResult>("POST", `/invites/${encodeURIComponent(token)}/redeem`),
  // Agent Store
  agents: (query?: string, category?: string) =>
    request("GET", `/agents${q({ q: query, category })}`, undefined, list(AgentRecord)),
  agent: (id: string) => request("GET", `/agents/${encodeURIComponent(id)}`, undefined, AgentRecord),
  agentByMxid: (mxid: string) => request("GET", `/agents/by-mxid/${encodeURIComponent(mxid)}`, undefined, AgentRecord),
  capabilities: () => request("GET", "/capabilities", undefined, list(CapabilityManifest)),
  myAgents: () => request("GET", "/me/agents", undefined, list(AgentRecord)),
  myInstalls: () => request("GET", "/me/installs", undefined, list(MyInstall)),
  /** Paid agents need `accept`: the exact price the person confirmed (402 otherwise). */
  install: (id: string, body: InstallRequest = {}) =>
    request<{ agent: AgentRecord; install: MyInstall }>("POST", `/me/agents/${encodeURIComponent(id)}/install`, body),
  saveSettings: (id: string, settings: Record<string, ConfigValue | null>) =>
    request("PUT", `/me/agents/${encodeURIComponent(id)}/settings`, { settings }, MyInstall),
  /** The name, gender and picture you give your agent. */
  savePersona: (id: string, persona: AgentPersona) => request("PUT", `/me/agents/${encodeURIComponent(id)}/persona`, persona, MyInstall),
  savePermissions: (id: string, permissions: AgentPermissions) =>
    request("PUT", `/me/agents/${encodeURIComponent(id)}/permissions`, permissions, MyInstall),
  uninstall: (id: string) => request("DELETE", `/me/agents/${encodeURIComponent(id)}/install`),
  /** Switch one of the agent's abilities on or off for you (a paid one needs its price accepted). */
  setAbility: (id: string, name: string, body: AbilityToggle) =>
    request("PUT", `/me/agents/${encodeURIComponent(id)}/abilities/${encodeURIComponent(name)}`, body, MyInstall),
  updateAgent: (id: string, patch: Partial<AgentManifest>) => request("PATCH", `/developer/agents/${encodeURIComponent(id)}`, patch, AgentRecord),
  registerAgent: (manifest: AgentManifest) =>
    request<{ agent: AgentRecord; credentials: AgentCredentials }>("POST", "/developer/agents", manifest),
  rotateAgent: (id: string) => request<AgentCredentials>("POST", `/developer/agents/${encodeURIComponent(id)}/rotate`),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  // The homeserver's agent policy explains refused invites (infra/synapse/modules).
  const reason = (err as { data?: { w4_reason?: unknown } } | null)?.data?.w4_reason;
  if (typeof reason === "string" && reason) return reason;
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong. Please try again.";
}
