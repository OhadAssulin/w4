// Call history for the timeline: what happened to each call that was started
// (answered and for how long, missed, declined, no answer). Pure, unit tested.

export interface CallStart {
  id: string;
  senderId: string;
  ts: number;
}

/** A call membership change: someone joined (or left) the room's call. */
export interface CallPresence {
  userId: string;
  ts: number;
  joined: boolean;
}

export interface CallDecline {
  /** The call start (notification event) it answers. */
  callId: string;
  userId: string;
}

export type CallOutcome = "answered" | "missed" | "declined" | "no-answer";

export interface CallResult {
  outcome: CallOutcome;
  /** Who declined, when outcome is "declined". */
  declinedBy: string | null;
  /** From the first answer to the last person leaving; null while it may still run. */
  durationMs: number | null;
  /** The newest call in the room (the only one that can still be in progress). */
  latest: boolean;
}

/** Who is in the call right after `ts`, replaying every membership change up to then. */
function inCallAt(presence: CallPresence[], ts: number): Set<string> {
  const inside = new Set<string>();
  for (const p of presence) {
    if (p.ts > ts) break;
    if (p.joined) inside.add(p.userId);
    else inside.delete(p.userId);
  }
  return inside;
}

/** The first join by someone other than the caller while the call is still running. */
function firstAnswer(call: CallStart, presence: CallPresence[], window: CallPresence[]): CallPresence | undefined {
  // The caller joins a moment before announcing the call.
  const inside = inCallAt(presence, call.ts + 2_000);
  inside.add(call.senderId);
  for (const p of window) {
    if (p.joined && p.userId !== call.senderId && inside.size > 0) return p;
    if (p.joined) inside.add(p.userId);
    else inside.delete(p.userId);
  }
  return undefined;
}

/** When the call first had nobody left in it after being answered (null while it's still going). */
function emptiedAt(call: CallStart, presence: CallPresence[], window: CallPresence[], answer: CallPresence): number | null {
  const inside = inCallAt(presence, call.ts);
  inside.add(call.senderId);
  for (const p of window) {
    if (p.joined) inside.add(p.userId);
    else inside.delete(p.userId);
    if (p.ts >= answer.ts && inside.size === 0) return p.ts;
  }
  return null;
}

export function callResults(starts: CallStart[], presence: CallPresence[], declines: CallDecline[], me: string): Map<string, CallResult> {
  const sorted = [...starts].sort((a, b) => a.ts - b.ts);
  const timeline = [...presence].sort((a, b) => a.ts - b.ts);
  const out = new Map<string, CallResult>();
  sorted.forEach((call, i) => {
    const until = sorted[i + 1]?.ts ?? Infinity;
    const window = timeline.filter((p) => p.ts >= call.ts && p.ts < until);
    const answer = firstAnswer(call, timeline, window);
    const decline = declines.find((d) => d.callId === call.id && d.userId !== call.senderId);
    let outcome: CallOutcome;
    if (answer) outcome = "answered";
    else if (decline) outcome = "declined";
    else if (call.senderId === me) outcome = "no-answer";
    else outcome = "missed";
    const endedAt = answer ? emptiedAt(call, timeline, window, answer) : null;
    const durationMs = answer && endedAt ? endedAt - answer.ts : null;
    out.set(call.id, { outcome, declinedBy: outcome === "declined" ? (decline?.userId ?? null) : null, durationMs, latest: i === sorted.length - 1 });
  });
  return out;
}

/** "3 min", "45 s", "1 h 05 min" */
/** A call notification (m.rtc.notification) for a video call, not a voice one. */
export function isVideoCall(content: Record<string, unknown>): boolean {
  return /video/.test(String(content["m.call.intent"] ?? ""));
}

export function formatCallDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
