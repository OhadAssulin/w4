// Should the agent answer this message? Pure logic, per docs/plan/contracts.md:
//  - never its own messages, edits, notices or app cards
//  - direct rooms (2 members): always
//  - otherwise when @mentioned (m.mentions or its name in the text), replied
//    to, or when the room set w4.agent.mode to "active"
//  - messages from other agents only when they explicitly address this agent
//    (prevents agent ↔ agent loops)

export type AgentModeName = "mention" | "active" | "direct";

export interface RespondInput {
  myUserId: string;
  /** Names people use for the agent: display name, agent id, localpart. */
  myNames: string[];
  sender: string;
  senderIsAgent: boolean;
  isDirect: boolean;
  mode?: AgentModeName;
  msgtype: string;
  body: string;
  formattedBody?: string;
  mentions?: { user_ids?: string[]; room?: boolean };
  /** Sender of the event this message replies to, if any. */
  replyToSender?: string | null;
  isEdit?: boolean;
}

export interface RespondDecision {
  mentionsMe: boolean;
  isReplyToMe: boolean;
  shouldRespond: boolean;
  reason: "own" | "ignored-type" | "edit" | "agent" | "direct" | "mention" | "reply" | "active" | "not-addressed";
}

const RESPONDABLE_TYPES = new Set(["m.text", "m.emote", "m.image", "m.file"]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "Scout", "@scout", "scout," … but not "boyscouts". */
export function textMentions(body: string, names: string[]): boolean {
  return names
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .some((n) => new RegExp(`(^|[^\\p{L}\\p{N}_])@?${escapeRegExp(n)}(?![\\p{L}\\p{N}_])`, "iu").test(body));
}

export function explicitlyMentions(input: Pick<RespondInput, "mentions" | "formattedBody" | "myUserId">): boolean {
  if (input.mentions?.user_ids?.includes(input.myUserId)) return true;
  const link = `https://matrix.to/#/${input.myUserId}`;
  return !!input.formattedBody && (input.formattedBody.includes(link) || input.formattedBody.includes(encodeURI(link)));
}

export function decideResponse(input: RespondInput): RespondDecision {
  const explicit = explicitlyMentions(input);
  // Intentional mentions (m.mentions) or the agent's name typed in the text both count:
  // people often write "Scout, what do you think?" without picking a mention pill.
  const mentionsMe = explicit || textMentions(input.body, input.myNames);
  const isReplyToMe = !!input.replyToSender && input.replyToSender === input.myUserId;
  const base = { mentionsMe, isReplyToMe };

  if (input.sender === input.myUserId) return { ...base, shouldRespond: false, reason: "own" };
  if (input.isEdit) return { ...base, shouldRespond: false, reason: "edit" };
  if (!RESPONDABLE_TYPES.has(input.msgtype)) return { ...base, shouldRespond: false, reason: "ignored-type" };
  if (input.senderIsAgent) {
    const addressed = explicit || isReplyToMe;
    return { ...base, shouldRespond: addressed, reason: addressed ? "mention" : "agent" };
  }
  if (input.isDirect) return { ...base, shouldRespond: true, reason: "direct" };
  if (mentionsMe) return { ...base, shouldRespond: true, reason: "mention" };
  if (isReplyToMe) return { ...base, shouldRespond: true, reason: "reply" };
  if (input.mode === "active") return { ...base, shouldRespond: true, reason: "active" };
  return { ...base, shouldRespond: false, reason: "not-addressed" };
}

/** Limits how often other agents can trigger this one in a room (loop breaker). */
export class AgentLoopGuard {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly max = 4,
    private readonly windowMs = 10 * 60_000,
  ) {}

  allow(roomId: string, now = Date.now()): boolean {
    const recent = (this.hits.get(roomId) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(roomId, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(roomId, recent);
    return true;
  }
}
