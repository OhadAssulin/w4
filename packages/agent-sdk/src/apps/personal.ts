// Per-person entries in an app's shared state (submissions[userId], results[userId]).
// Each is replaced whole: a JSON merge patch would keep answers someone dropped.
import type { AgentCore } from "../core.js";
import type { RoomHandle } from "../room/handle.js";
import type { AppStateSnapshot } from "../types.js";
import { nextSnapshot } from "./store.js";

type State = Record<string, unknown>;

const obj = (v: unknown): State => (v && typeof v === "object" && !Array.isArray(v) ? (v as State) : {});

/** Pure: the state with one person's entries set (key → value; null removes theirs). */
export function withPersonal(state: State, userId: string, entries: Record<string, unknown>): State {
  const next = { ...state };
  for (const [key, value] of Object.entries(entries)) {
    const bag = { ...obj(state[key]) };
    if (value === null) delete bag[userId];
    else bag[userId] = value;
    next[key] = bag;
  }
  return next;
}

/** Sets one person's entries in one of this agent's apps, for everyone. Null: it isn't this agent's app. */
export function putPersonal(core: AgentCore, handle: RoomHandle, appEventId: string, userId: string, entries: Record<string, unknown>, description: string): Promise<AppStateSnapshot | null> {
  return core.apps.withLock(appEventId, async () => {
    const current = await handle.getAppState(appEventId);
    if (!current) return null;
    const next = nextSnapshot(current, withPersonal(current.state, userId, entries), { replace: true });
    await handle.broadcast(next, description);
    return next;
  });
}
