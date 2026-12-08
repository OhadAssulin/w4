// App AI between the side that holds the keys (the desktop's main process, the phone bridge) and the UI.
// The UI gets state without secrets, starts tasks and receives their streamed events. See docs/plan/ai.

import type { AiEvent, AiFeature, AiTask, CatalogModel, ModelChoice, Vendor } from "@w4/ai";

/** How a connection did the last time it was tested or used. */
export type ConnectionHealth =
  | { state: "untested" }
  | { state: "works"; models: number; at: number }
  | { state: "rejected"; message: string }
  | { state: "failed"; message: string };

/** This device's model setup, as found on disk (desktop only). Never holds the token. */
export interface DeviceSetup {
  /** A LiteLLM (or other OpenAI-compatible) proxy, or Bedrock through an AWS profile (not supported yet). */
  kind: "litellm" | "bedrock-aws";
  host: string;
  /** Claude Code's settings file, or the environment W4 was started from. */
  from: "claude-code" | "environment";
  /** LiteLLM's Bedrock pass-through is set up too (Claude Code talks Bedrock through it). */
  bedrock: boolean;
}

export interface AiKeyInfo {
  vendor: Vendor;
  /** The key's last four characters, for recognizing it. */
  last4: string;
  health: ConnectionHealth;
  /** The device it came from, when it was synced here. */
  from: string | null;
}

export const CATCH_UP_AT = [30, 50, 100] as const;
export type CatchUpAt = (typeof CATCH_UP_AT)[number];

export interface AiPrefs {
  features: Record<AiFeature, boolean>;
  /** Offer "Catch me up" from this many new messages. */
  catchUpAt: CatchUpAt;
  /** Your language (a tag like "en"); null: the system's. */
  language: string | null;
  /** Other languages you read. */
  alsoRead: string[];
}

/** Which connection runs requests: this device's setup, or the API keys (the model's vendor picks the key). */
export type AiSource = "device" | "keys";

export interface AiState {
  /** The App AI switch (this device only). */
  enabled: boolean;
  /** This platform can use a device setup (desktop). */
  deviceSupported: boolean;
  device: { setup: DeviceSetup | null; health: ConnectionHealth };
  keys: Partial<Record<Vendor, AiKeyInfo>>;
  source: AiSource;
  /** What the source serves. */
  catalog: CatalogModel[];
  choice: ModelChoice | null;
  /** The choice resolved on the source; null when nothing can run. */
  model: CatalogModel | null;
  /** Said once: a pinned version that's gone, replaced by the family's newest. */
  notice: string | null;
  prefs: AiPrefs;
  /** Hosts the privacy note was shown for ("Text you choose is sent to …"). */
  noted: string[];
  /** The source's host, for the privacy note ("ext-litellm.example.com", "api.openai.com"). */
  host: string | null;
  /** App AI is on, the source works and a model resolved: features can run (each behind its own switch). */
  ready: boolean;
}

export type SetKeyResult = { ok: true; state: AiState } | { ok: false; error: string };

export interface AiBridge {
  state(): Promise<AiState>;
  onChange(cb: (state: AiState) => void): () => void;
  setEnabled(on: boolean): Promise<AiState>;
  /** Look for this device's setup again (reads local files; no network). */
  detect(): Promise<AiState>;
  /** Test the source: list its models (a network request). */
  test(): Promise<AiState>;
  setSource(source: AiSource): Promise<AiState>;
  /** Test a key, then save it (it isn't saved when the test fails). */
  setKey(vendor: Vendor, key: string): Promise<SetKeyResult>;
  removeKey(vendor: Vendor): Promise<AiState>;
  setModel(choice: ModelChoice): Promise<AiState>;
  setPrefs(patch: Partial<AiPrefs>): Promise<AiState>;
  /** The privacy note for this host was shown. */
  noteSeen(host: string): Promise<AiState>;
  /** Start a task; its events arrive through onEvent with this id. */
  run(id: string, task: AiTask): void;
  cancel(id: string): void;
  onEvent(cb: (event: AiEvent) => void): () => void;
  /** Desktop: Summarize was picked in a website's right-click menu. */
  onPageAction?(cb: (selection: PageSelection) => void): () => void;
}

/** Text selected on a website, with the page it's on. */
export interface PageSelection {
  text: string;
  title: string;
  url: string;
}

export const AI = {
  state: "ai:state",
  changed: "ai:changed",
  setEnabled: "ai:set-enabled",
  detect: "ai:detect",
  test: "ai:test",
  setSource: "ai:set-source",
  setKey: "ai:set-key",
  removeKey: "ai:remove-key",
  setModel: "ai:set-model",
  setPrefs: "ai:set-prefs",
  noteSeen: "ai:note-seen",
  run: "ai:run",
  cancel: "ai:cancel",
  event: "ai:event",
  pageAction: "ai:page-action",
} as const;
