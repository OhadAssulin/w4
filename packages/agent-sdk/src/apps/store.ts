// Shared app state owned by this agent: one versioned JSON document per app
// card. The room is the source of truth (w4.app.update events); a local
// cache avoids replaying history on every call.
import type { MatrixClient } from "@vector-im/matrix-bot-sdk";
import { mergeState, isPlainObject } from "@w4/app-kit";
import { AppMessage, AppUpdate, W4 } from "@w4/events";
import type { AppStateSnapshot } from "../types.js";
import { KeyedQueue } from "../util/async.js";
import { JsonFile } from "../util/json-file.js";
import { decryptIfNeeded, scanRoom, type RawEvent } from "../matrix/history.js";

/** Max serialized state size. Keeps updates well inside Matrix event limits. */
export const MAX_STATE_BYTES = 32_000;

export class StateTooLargeError extends Error {
  constructor(bytes: number) {
    super(`App state would be ${bytes} bytes; the limit is ${MAX_STATE_BYTES}. Store less data in shared state.`);
    this.name = "StateTooLargeError";
  }
}

/** Pure: next snapshot after applying a patch (or replacing the state). */
export function nextSnapshot(
  current: AppStateSnapshot,
  patch: Record<string, unknown>,
  opts: { replace?: boolean; me?: string } = {},
): AppStateSnapshot {
  const state = opts.replace ? { ...patch } : mergeState(current.state, patch, opts.me);
  const bytes = Buffer.byteLength(JSON.stringify(state));
  if (bytes > MAX_STATE_BYTES) throw new StateTooLargeError(bytes);
  return { ...current, state, version: current.version + 1, updatedAt: Date.now() };
}

/** Pure: pick the authoritative snapshot from the card and its updates. */
export function snapshotFromEvents(appEventId: string, roomId: string, owner: string, events: RawEvent[]): AppStateSnapshot | null {
  let best: AppStateSnapshot | null = null;
  for (const ev of events) {
    if (ev.sender !== owner) continue;
    if (ev.type === W4.APP_UPDATE) {
      const u = AppUpdate.safeParse(ev.content);
      if (!u.success || u.data.appEventId !== appEventId) continue;
      const state = u.data.result.structuredContent?.state;
      if (!isPlainObject(state)) continue;
      if (!best || u.data.version > best.version) {
        best = { appEventId, roomId, version: u.data.version, state, updatedAt: ev.origin_server_ts };
      }
    }
  }
  return best;
}

function snapshotFromCard(ev: RawEvent, roomId: string): AppStateSnapshot | null {
  const msg = AppMessage.safeParse(ev.content);
  if (!msg.success) return null;
  const card = msg.data[W4.APP_MSGTYPE];
  const sc = card.initialResult?.structuredContent;
  const state = isPlainObject(sc?.state) ? sc.state : {};
  const version = typeof sc?.version === "number" ? sc.version : 0;
  const capabilityId = typeof ev.content["w4.capability"] === "string" ? (ev.content["w4.capability"] as string) : undefined;
  return { appEventId: ev.event_id, roomId, instanceId: card.instanceId, title: card.title, version, state, updatedAt: ev.origin_server_ts, capabilityId };
}

export class AppStateStore {
  private file: JsonFile<{ apps: Record<string, AppStateSnapshot> }>;
  private locks = new KeyedQueue();

  constructor(
    path: string,
    private readonly client: () => MatrixClient,
    private readonly owner: () => string,
  ) {
    this.file = new JsonFile(path, { apps: {} });
  }

  /** Serialize all mutations of one app. */
  withLock<T>(appEventId: string, fn: () => Promise<T>): Promise<T> {
    return this.locks.run(`app:${appEventId}`, fn);
  }

  cached(appEventId: string): AppStateSnapshot | undefined {
    return this.file.value.apps[appEventId];
  }

  forRoom(roomId: string): AppStateSnapshot[] {
    return Object.values(this.file.value.apps)
      .filter((a) => a.roomId === roomId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  save(snapshot: AppStateSnapshot): void {
    this.file.update((d) => {
      d.apps[snapshot.appEventId] = snapshot;
    });
  }

  /** Cached snapshot, or rebuild it from the room (card + latest update). */
  async get(roomId: string, appEventId: string): Promise<AppStateSnapshot | null> {
    const hit = this.cached(appEventId);
    if (hit) return hit;
    const loaded = await this.replay(roomId, appEventId);
    if (loaded) this.save(loaded);
    return loaded;
  }

  private replay(roomId: string, appEventId: string): Promise<AppStateSnapshot | null> {
    return replayAppState(this.client(), roomId, appEventId, this.owner());
  }

  flush(): void {
    this.file.flush();
  }
}

/**
 * An app's shared state, replayed from the room: its card, then the newest
 * w4.app.update its agent sent. `owner`: only an app by this sender (else any
 * app, read-only: updates count only from the card's sender).
 */
export async function replayAppState(client: MatrixClient, roomId: string, appEventId: string, owner?: string): Promise<AppStateSnapshot | null> {
  let card: AppStateSnapshot | null = null;
  let sender: string;
  try {
    const raw = (await client.doRequest(
      "GET",
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/event/${encodeURIComponent(appEventId)}`,
    )) as RawEvent;
    const ev = await decryptIfNeeded(client, roomId, raw);
    if (!ev || (owner && ev.sender !== owner)) return null;
    sender = ev.sender;
    card = snapshotFromCard(ev, roomId);
  } catch {
    return null;
  }
  if (!card) return null;
  const events: RawEvent[] = [];
  for await (const ev of scanRoom(client, roomId, { pageSize: 100, maxPages: 5 })) {
    if (ev.type === W4.APP_UPDATE) events.push(ev);
    if (ev.event_id === appEventId) break;
  }
  const latest = snapshotFromEvents(appEventId, roomId, sender, events);
  return latest && latest.version >= card.version ? { ...card, ...latest, instanceId: card.instanceId, title: card.title } : card;
}
