// Public types of @w4/agent-sdk.
import type { AppCall, AppCard, ApprovalKind, Mandate, MessageRefs, Money, RoomLayout, Spend, Suggestion, ToolResult } from "@w4/events";
import type { TemplateName } from "@w4/app-kit";

export type { AppCall, AppCard, Mandate, Money, Spend, Suggestion, ToolResult };

export interface Member {
  userId: string;
  displayName: string;
  isAgent: boolean;
  membership?: "join" | "invite";
}

export interface RoomInfo {
  id: string;
  name: string;
  /** Exactly two members (the agent and one other participant). */
  isDirect: boolean;
  isEncrypted: boolean;
  members: Member[];
  /** How this agent participates here (w4.agent.mode for the agent). "owner": only its owner. */
  mode?: "mention" | "active" | "owner" | "direct";
  /** Whose agent it is here, and the name, gender and picture they gave it (w4.agent.owner, written by this agent). */
  owner?: { userId: string; name?: string; gender?: "male" | "female" | "nonbinary"; avatarUrl?: string };
  /** Capability ids granted to this agent here (w4.agent.capabilities). */
  capabilities: string[];
  /** The room split into areas (w4.layout), or null: just the conversation. */
  layout: RoomLayout | null;
  /** This agent may change the layout (its owner, or the room's creator, gave it the permission). */
  canEditLayout: boolean;
}

export interface HistoryEntry {
  eventId: string;
  sender: string;
  senderName: string;
  isAgent: boolean;
  isMe: boolean;
  ts: number;
  /** "text" for ordinary messages, "app" for app cards. */
  kind: "text" | "app" | "notice" | "emote" | "media";
  body: string;
  app?: { instanceId: string; title: string; summary: string };
  /** The apps and ability the message refers to with @ (w4.refs). */
  refs?: MessageRefs;
}

export type SuggestionInput = string | Suggestion;

export interface ReplyOptions {
  suggestions?: SuggestionInput[];
  /** Reply to (quote) the triggering message. */
  quote?: boolean;
  /** User ids to mention (notifies them). */
  mentions?: string[];
  /** Send as m.notice instead of m.text. */
  notice?: boolean;
  /** Extra content keys merged into the event (advanced). */
  extra?: Record<string, unknown>;
}

/**
 * Where an app first shows: "panel" (the side panel, the default) or "inline"
 * (right in the conversation). People can move it either way afterwards.
 */
export type AppPlacement = "panel" | "inline";

/** Ways to post an app card. Templates are instant and need no LLM. */
export type AppInput =
  | { card: AppCard; capabilityId?: string }
  | {
      template: TemplateName;
      data: unknown;
      title?: string;
      summary?: string;
      icon?: string;
      displayMode?: AppPlacement;
    }
  | {
      html: string;
      state?: Record<string, unknown>;
      title: string;
      summary?: string;
      icon?: string;
      csp?: { connectDomains?: string[]; resourceDomains?: string[] };
      displayMode?: AppPlacement;
    };

export interface SentApp {
  /** With `inLayout`: it got an area in the room's layout. */
  placed?: boolean;
  eventId: string;
  instanceId: string;
  title: string;
}

export interface AppStateSnapshot {
  appEventId: string;
  roomId: string;
  instanceId?: string;
  title?: string;
  version: number;
  state: Record<string, unknown>;
  updatedAt: number;
  /** Capability whose MCP server owns this app's tools (standard MCP Apps). */
  capabilityId?: string;
}

export interface UpdateAppOptions {
  description?: string;
  /** Replace the whole state instead of merging the patch. */
  replace?: boolean;
  /** User id substituted for "$me" keys. */
  me?: string;
}

export interface ApprovalInput {
  /** Who may answer. Required unless mandateId points to a mandate with an owner. */
  approver?: string;
  kind: ApprovalKind;
  title: string;
  description?: string;
  amount?: Money | number;
  mandateId?: string;
  details?: { label: string; value: string }[];
  /** Give up after this long (default 24h). */
  timeoutMs?: number;
}

export interface ApprovalOutcome {
  requestId: string;
  status: "approved" | "declined" | "expired";
  note?: string;
  by?: string;
  responseEventId?: string;
}

export interface MandateInput {
  owner: string;
  title: string;
  /** Amount in minor units (cents), or Money. */
  limit: Money | number;
  currency?: string;
  period?: Mandate["period"];
  rules?: string[];
  perPurchaseLimit?: Money | number;
}

export interface MandateView extends Mandate {
  /** Remaining budget this period in minor units. */
  remaining: number;
  spent: number;
}

export interface SpendInput {
  mandateId: string;
  amount: Money | number;
  description: string;
  merchant?: string;
  /** Set when the purchase is above the per-purchase limit and was approved. */
  approvalRequestId?: string;
}

export type { Spend as SpendRecord };

export interface AgentStatus {
  userId: string | null;
  deviceId: string | null;
  state: "created" | "starting" | "running" | "reconnecting" | "stopped" | "error";
  rooms: number;
  startedAt: number | null;
  lastEventAt: number | null;
  lastError: string | null;
  handled: { messages: number; appCalls: number; errors: number };
}
