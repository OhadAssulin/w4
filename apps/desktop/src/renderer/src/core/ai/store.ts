// App AI in the UI: the state from the side that holds the keys (bridge.ai: the desktop's main process, or the
// phone bridge), and the gate every entry point reads: useAi((s) => s.can(feature)). See docs/plan/ai.

import { create } from "zustand";
import type { AiFeature } from "@w4/ai";
import type { AiState } from "../../../../shared/ai";
import { useUi } from "@/stores/ui";
import { bridge } from "../config";

export const ai = bridge.ai;

interface AiStore {
  state: AiState | null;
  /** A feature shows only when it can run: App AI on, a working connection, a model, and its own switch. */
  can: (feature: AiFeature) => boolean;
}

export const useAi = create<AiStore>((_set, get) => ({
  state: null,
  can: (feature) => {
    const s = get().state;
    return Boolean(s?.ready && s.prefs.features[feature]);
  },
}));

export function setAiState(state: AiState): void {
  useAi.setState({ state });
}

let started = false;

/** Listens to the bridge (once) and loads the state. */
export function startAi(): void {
  if (started || !ai) return;
  started = true;
  ai.onChange(setAiState);
  void ai.state().then(setAiState).catch(() => undefined);
}

/** Runs a bridge call that returns the new state; a failure becomes a toast. */
export async function aiAction(call: () => Promise<AiState>, failed = "Couldn't change that. Try again."): Promise<void> {
  try {
    setAiState(await call());
  } catch {
    useUi.getState().toast(failed, "error");
  }
}

/** Your language: the one you picked, or the system's ("en-US" → "en"). */
export function yourLanguage(state: AiState | null): string {
  return state?.prefs.language ?? (navigator.language || "en").split("-")[0]!;
}
