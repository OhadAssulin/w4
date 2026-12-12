// Matrix event type identifiers used by W4. All are sent inside
// end-to-end encrypted rooms, so the homeserver only ever sees ciphertext.
export const W4 = {
  /** msgtype on m.room.message: an interactive app card. */
  APP_MSGTYPE: "w4.app",
  /** Content key on m.room.message holding quick-reply suggestions. */
  SUGGESTIONS_KEY: "w4.suggestions",
  /** Content key on m.room.message marking an agent-authored message. */
  AGENT_KEY: "w4.agent",
  /** Message event: a participant's app asks the agent to run a tool. */
  APP_CALL: "w4.app.call",
  /** Message event: the agent's answer to a single app call. */
  APP_RESULT: "w4.app.result",
  /** Message event: new shared app state, applied by every participant. */
  APP_UPDATE: "w4.app.update",
  /** Message event: a person asks an agent to turn one of its messages into an inline UI. */
  CONVERT_REQUEST: "w4.convert.request",
  /** Content key on an app message: the agent's own message this app takes the place of. */
  REPLACES_KEY: "w4.replaces",
  /** Content key on a message: the apps and the agent's ability it refers to with @ (refs.ts). */
  REFS_KEY: "w4.refs",
  /** Content key in an app message's m.new_content: which change of the app this is (AppRevision). */
  REVISION_KEY: "w4.revision",
  /** Message event: someone in the room asks an app's agent to put back the app's previous version. */
  APP_UNDO: "w4.app.undo",
  /** State event (state_key = mandate id): an agent spending mandate. */
  MANDATE: "w4.mandate",
  /** Message event: the agent asks a person to approve something. */
  APPROVAL_REQUEST: "w4.approval.request",
  /** Message event: the person's decision, signed by their device. */
  APPROVAL_RESPONSE: "w4.approval.response",
  /** Message event: an agent records a (v1: simulated) spend under a mandate. */
  SPEND: "w4.spend",
  /** State event (state_key = ""): room presentation (icon, kind). */
  ROOM: "w4.room",
  /** State event (state_key = agent mxid): capabilities granted in this room. */
  AGENT_CAPABILITIES: "w4.agent.capabilities",
  /** State event (state_key = agent mxid): how the agent participates. */
  AGENT_MODE: "w4.agent.mode",
  /** State event (state_key = agent mxid, by the agent): whose agent it is here, and its name. */
  AGENT_OWNER: "w4.agent.owner",
  /** Message event: the owner asks their agent to re-read its name and picture. */
  AGENT_REFRESH: "w4.agent.refresh",
  /** State event (state_key = ""): an agent started this room on someone's behalf. */
  DELEGATION: "w4.delegation",
  /** State event (state_key = ""): the room split into areas (layout.ts). Changed by layout editors only. */
  LAYOUT: "w4.layout",
  /** Message event (encrypted): the page a website area shows; its area's ref points at the latest. */
  LAYOUT_SITE: "w4.layout.site",
  /** Content key on a message: it starts a topic (a named thread a chat area can show). */
  TOPIC_KEY: "w4.topic",
  /** Content key on a message: App AI wrote it (the sender sent an AI result to the chat). Shown to everyone. */
  AI_GENERATED_KEY: "ai.w4.generated",
  /** Account data: names and pictures you gave people and agents (private to you). */
  CONTACTS: "w4.contacts",
  /** Account data: per-user sidebar organisation (pins, workspaces). */
  SIDEBAR: "w4.sidebar",
  /** Account data: where you put apps (inline / side panel) and the apps you saved. */
  APPS: "w4.apps",
  /** Account data: your pinned websites. */
  SITES: "w4.sites",
  /** Account data: the background you chose for each conversation (yours only, on all your devices). */
  BACKGROUNDS: "w4.backgrounds",
  /** Account data: who may add you to groups without asking (PrivacyPrefs). */
  PRIVACY: "w4.privacy",
  /** Account data: what happens to your conversations over time (pin the ones you start, delete quiet ones). */
  CONVERSATIONS: "w4.conversations",
  /** To-device, encrypted to your own verified devices: the conversation you're in and its draft. */
  HANDOFF: "w4.handoff",
  /**
   * To-device event: what an agent is doing right now ("Searching the web").
   * Content is a room event encrypted with the room's Megolm session (so only
   * members can read it) and never stored in the room's history.
   */
  AGENT_ACTIVITY: "w4.agent.activity",
  /** Event type inside the decrypted activity payload. */
  ACTIVITY: "w4.activity",
} as const;

export type W4EventType = (typeof W4)[keyof typeof W4];

/**
 * A profile (Arc/Dia style): its own conversations, websites and website
 * logins. Built-in ids are kept for data from before custom profiles.
 * A Workspace is a profile id.
 */
export const WORKSPACES = ["personal", "work", "community"] as const;
export type Workspace = string;
/** The profile everything falls back to; it can't be deleted. */
export const HOME_PROFILE = "personal";
