// Typed client for the Web4 API (services/api). Bearer = Matrix access token.
import {
  AgentRecord,
  AuthProviders,
  CapabilityManifest,
  Friend,
  FriendRequest,
  Invite,
  LoginResult,
  Me,
  Profile,
  type AgentCredentials,
  type AgentManifest,
} from "@w4/events";
import type { z } from "zod";
import { config } from "./config";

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

async function request<T>(method: string, path: string, body?: unknown, schema?: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach Web4 right now. Check your connection.", 0, "offline");
  }
  const text = await res.text();
  const data: unknown = text ? safeJson(text) : null;
  if (!res.ok) {
    const body = (data ?? {}) as { error?: { code?: string; message?: string } | string; message?: string };
    const err = typeof body.error === "object" ? body.error : { message: body.message ?? body.error };
    const message = res.status >= 500 ? "Web4 is having trouble right now. Try again in a moment." : err?.message;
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
  phoneStart: (phone: string) => request<{ ok: boolean }>("POST", "/auth/phone/start", { phone }),
  verifyCode: (target: string, code: string) => request("POST", "/auth/code/verify", { target, code }, LoginResult),
  exchange: (code: string) => request("POST", "/auth/exchange", { code }, LoginResult),
  oidcStartUrl: (provider: string) =>
    `${config.apiUrl}/auth/oidc/${encodeURIComponent(provider)}/start?redirect=${encodeURIComponent("w4://auth")}`,
  // Profiles
  me: () => request("GET", "/me", undefined, Me),
  updateMe: (patch: Partial<Pick<Me, "displayName" | "handle" | "avatarUrl" | "bio" | "discoverable">>) =>
    request("PATCH", "/me", patch, Me),
  onboarded: (personalAgentRoomId: string) => request("POST", "/me/onboarded", { personalAgentRoomId }),
  profile: (userId: string) => request("GET", `/profiles/${encodeURIComponent(userId)}`, undefined, Profile),
  searchUsers: (query: string) => request("GET", `/users/search${q({ q: query })}`, undefined, list(Profile)),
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
  install: (id: string) => request("POST", `/me/agents/${encodeURIComponent(id)}/install`),
  uninstall: (id: string) => request("DELETE", `/me/agents/${encodeURIComponent(id)}/install`),
  registerAgent: (manifest: AgentManifest) =>
    request<{ agent: AgentRecord; credentials: AgentCredentials }>("POST", "/developer/agents", manifest),
  rotateAgent: (id: string) => request<AgentCredentials>("POST", `/developer/agents/${encodeURIComponent(id)}/rotate`),
  eventsUrl: (accessToken: string) => `${config.apiUrl}/events?access_token=${encodeURIComponent(accessToken)}`,
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong. Please try again.";
}
