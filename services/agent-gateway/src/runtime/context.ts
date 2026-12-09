// The per-turn context: who's here, what was said, open apps and their
// state, mandates, capabilities, and what triggered this turn. Rendered as
// one user message (the system prompt stays stable and cached).
import { agentLocalpart, formatMoney, type AgentInstallation, type ConfigField } from "@w4/events";
import type { AppStateSnapshot, HistoryEntry, MandateView, RoomInfo } from "@w4/agent-sdk";

/** One of the agent's abilities, invoked with "@<agent>:<name>": the job is known before the turn starts. */
export interface AbilityTurn {
  name: string;
  description: string;
  /** The hosted runtime's own lines for it (private, like the system prompt). */
  instructions?: string;
}

export type Trigger =
  | { kind: "message"; senderName: string; senderId: string; text: string; addressed: boolean; eventId?: string; ability?: AbilityTurn }
  | { kind: "app_call"; senderName: string; senderId: string; appTitle: string; appEventId: string; prompt: string; context?: unknown }
  | { kind: "approval"; approverName: string; title: string; status: string; note?: string; mandateId?: string };

export interface TurnContextInput {
  agentName: string;
  agentId: string;
  room: RoomInfo;
  history: HistoryEntry[];
  apps: AppStateSnapshot[];
  mandates: MandateView[] | null;
  capabilities: { id: string; name: string; tagline: string }[];
  trigger: Trigger;
  /** The sender's install (the settings they chose for this agent), when they added it. */
  installation?: AgentInstallation | null;
  fields?: ConfigField[];
  /** The apps the message refers to with @ (describeRefApps), or "". */
  refApps?: string;
  now?: Date;
}

const MAX_STATE_CHARS = 3000;
const MAX_MESSAGE_CHARS = 1500;

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}… [truncated]` : s;
}

function time(ts: number, now: Date): string {
  const d = new Date(ts);
  const sameDay = d.toDateString() === now.toDateString();
  const hm = d.toISOString().slice(11, 16);
  return sameDay ? hm : `${d.toISOString().slice(0, 10)} ${hm}`;
}

function attr(s: string): string {
  return s.replace(/"/g, "'");
}

function renderHistory(history: HistoryEntry[], agentId: string, now: Date): string {
  if (!history.length) return "(no earlier messages)";
  return history
    .map((h) => {
      const who = h.isMe ? `${h.senderName} (you)` : h.isAgent ? `${h.senderName} [agent]` : h.senderName;
      if (h.kind === "app") return `[${time(h.ts, now)}] ${who} posted app "${h.app?.title ?? h.body}" (appEventId ${h.eventId})`;
      return `[${time(h.ts, now)}] ${who}: ${clip(h.body, MAX_MESSAGE_CHARS)}`;
    })
    .join("\n")
    .replaceAll(`@${agentLocalpart(agentId)}`, "you");
}

function renderApps(apps: AppStateSnapshot[]): string {
  if (!apps.length) return "(none)";
  return apps
    .map((a) => `- "${a.title ?? "App"}" appEventId=${a.appEventId} version=${a.version}\n  state: ${clip(JSON.stringify(a.state), MAX_STATE_CHARS)}`)
    .join("\n");
}

function renderMandates(mandates: MandateView[]): string {
  if (!mandates.length) return "(none — you may not spend; propose a mandate first)";
  return mandates
    .map((m) => {
      const per = m.perPurchaseLimit ? `, ask above ${formatMoney(m.perPurchaseLimit)}` : "";
      const rules = m.rules.length ? `; rules: ${m.rules.join(" / ")}` : "";
      const left = formatMoney({ amount: m.remaining, currency: m.limit.currency });
      return `- "${m.title}" mandateId=${m.mandateId} status=${m.status} owner=${m.owner} limit=${formatMoney(m.limit)}/${m.period} remaining=${left}${per}${rules}`;
    })
    .join("\n");
}

/** Pure: what an ability turn is for, at the very top of the turn. */
export function renderAbility(a: AbilityTurn): string {
  const lines = [`<ability name="${attr(a.name)}">`, `This message uses your ability "${a.name}": ${a.description}. Do that job, with only what it needs.`];
  if (a.instructions?.trim()) lines.push(a.instructions.trim());
  lines.push(`</ability>`);
  return lines.join("\n");
}

function renderTrigger(t: Trigger): string {
  switch (t.kind) {
    case "message":
      if (t.ability) return `${t.senderName} (${t.senderId}) used your ability "${t.ability.name}":\n${clip(t.text, 4000) || "(nothing more written)"}`;
      return `New message from ${t.senderName} (${t.senderId})${t.addressed ? "" : " — not addressed to you; reply only if you add real value"}:\n${clip(t.text, 4000)}`;
    case "app_call":
      return `${t.senderName} (${t.senderId}) asked you from inside the app "${t.appTitle}" (appEventId ${t.appEventId}):\n${clip(t.prompt, 2000)}${
        t.context !== undefined ? `\nApp context: ${clip(JSON.stringify(t.context), 1500)}` : ""
      }\nAnswer in chat and/or update the app.`;
    case "approval":
      return `${t.approverName} ${t.status} your request "${t.title}"${t.mandateId ? ` (mandate ${t.mandateId})` : ""}${
        t.note ? ` with a note: ${clip(t.note, 500)}` : ""
      }. Acknowledge briefly and continue if there's a next step.`;
  }
}

/** What the sender set up for this agent. Secrets stay out of the prompt. */
function renderSettings(i: AgentInstallation, fields: ConfigField[]): string {
  const lines = fields
    .filter((f) => f.type !== "secret" && i.settings[f.key] !== undefined && i.settings[f.key] !== "")
    .map((f) => `- ${f.label}: ${clip(String(i.settings[f.key]), 300)}`);
  return [`${i.displayName} added you. Settings they chose for you:`, ...(lines.length ? lines : ["(none set)"])].join("\n");
}

/** Pure: the user message for one turn. */
export function renderTurnContext(input: TurnContextInput): string {
  const now = input.now ?? new Date();
  const kind = input.room.isDirect ? "direct conversation" : "group conversation";
  const members = input.room.members
    .map((m) => `- ${m.displayName} (${m.userId})${m.isAgent ? " — agent" : ""}${m.userId.startsWith(`@${agentLocalpart(input.agentId)}:`) ? " — you" : ""}${m.membership === "invite" ? " — invited" : ""}`)
    .join("\n");
  const sections = [
    ...(input.trigger.kind === "message" && input.trigger.ability ? [renderAbility(input.trigger.ability)] : []),
    `<room name="${attr(input.room.name)}" kind="${kind}" now="${now.toISOString().slice(0, 16)}Z">`,
    `<participants>\n${members}\n</participants>`,
    `<conversation>\n${renderHistory(input.history, input.agentId, now)}\n</conversation>`,
    `<open_apps>\n${renderApps(input.apps)}\n</open_apps>`,
  ];
  if (input.refApps) sections.push(input.refApps);
  if (input.mandates) sections.push(`<mandates>\n${renderMandates(input.mandates)}\n</mandates>`);
  if (input.capabilities.length) {
    sections.push(`<capabilities>\n${input.capabilities.map((c) => `- ${c.id}: ${c.name} — ${c.tagline}`).join("\n")}\n</capabilities>`);
  }
  if (input.installation) sections.push(`<sender_settings>\n${renderSettings(input.installation, input.fields ?? [])}\n</sender_settings>`);
  sections.push(`</room>`, `<trigger>\n${renderTrigger(input.trigger)}\n</trigger>`);
  return sections.join("\n");
}
