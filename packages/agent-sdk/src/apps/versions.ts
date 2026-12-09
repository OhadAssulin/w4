// An app card and the changes its agent made to it: m.replace edits of the card
// whose m.new_content carries a w4.revision. Only the card's sender can edit it
// (clients ignore edits from anyone else), so only its edits count here.
import type { MatrixClient } from "@vector-im/matrix-bot-sdk";
import { AppMessage, AppRevision, W4, type AppCard } from "@w4/events";
import { decryptIfNeeded, type RawEvent } from "../matrix/history.js";

export interface AppVersion {
  /** 0: the card as posted. */
  n: number;
  card: AppCard;
  /** null for the original. */
  revision: AppRevision | null;
  /** The card's event id for the original, else the edit's. */
  eventId: string;
  ts: number;
}

export interface AppVersions {
  appEventId: string;
  roomId: string;
  /** The app's agent: the card's sender. */
  sender: string;
  capabilityId?: string;
  /** The agent's message this app took the place of ("Convert to inline UI"). */
  replaces?: string;
  /** Oldest first, by n. */
  versions: AppVersion[];
  latest: AppVersion;
}

interface Relates {
  rel_type?: string;
  event_id?: string;
}

/** Pure: the versions behind an app, from its card event and the edits found for it. */
export function versionsFrom(roomId: string, original: RawEvent, edits: RawEvent[]): AppVersions | null {
  const msg = AppMessage.safeParse(original.content);
  if (!msg.success) return null;
  const byN = new Map<number, AppVersion>();
  byN.set(0, { n: 0, card: msg.data[W4.APP_MSGTYPE], revision: null, eventId: original.event_id, ts: original.origin_server_ts });
  for (const ev of edits) {
    const rel = ev.content["m.relates_to"] as Relates | undefined;
    if (ev.sender !== original.sender || rel?.rel_type !== "m.replace" || rel.event_id !== original.event_id) continue;
    const next = ev.content["m.new_content"] as Record<string, unknown> | undefined;
    const card = next ? AppMessage.safeParse(next) : null;
    const revision = next ? AppRevision.safeParse(next[W4.REVISION_KEY]) : null;
    if (!card?.success || !revision?.success) continue;
    const prev = byN.get(revision.data.n);
    if (prev && prev.ts > ev.origin_server_ts) continue;
    byN.set(revision.data.n, { n: revision.data.n, card: card.data[W4.APP_MSGTYPE], revision: revision.data, eventId: ev.event_id, ts: ev.origin_server_ts });
  }
  const versions = [...byN.values()].sort((a, b) => a.n - b.n);
  const capability = original.content["w4.capability"];
  const replaces = original.content[W4.REPLACES_KEY];
  return {
    appEventId: original.event_id,
    roomId,
    sender: original.sender,
    ...(typeof capability === "string" ? { capabilityId: capability } : {}),
    ...(typeof replaces === "string" ? { replaces } : {}),
    versions,
    latest: versions[versions.length - 1]!,
  };
}

/** The app card and its edits, read from the homeserver (null: not an app, or not readable). */
export async function loadAppVersions(client: MatrixClient, roomId: string, appEventId: string): Promise<AppVersions | null> {
  const room = encodeURIComponent(roomId);
  const id = encodeURIComponent(appEventId);
  let original: RawEvent | null;
  try {
    original = await decryptIfNeeded(client, roomId, (await client.doRequest("GET", `/_matrix/client/v3/rooms/${room}/event/${id}`)) as RawEvent);
  } catch {
    return null;
  }
  if (!original) return null;
  const edits: RawEvent[] = [];
  let from: string | undefined;
  for (let page = 0; page < 3; page++) {
    const qs: Record<string, string | number> = { limit: 100, dir: "b", ...(from ? { from } : {}) };
    let res: { chunk?: RawEvent[]; next_batch?: string };
    try {
      res = (await client.doRequest("GET", `/_matrix/client/v1/rooms/${room}/relations/${id}/m.replace`, qs)) as typeof res;
    } catch {
      break;
    }
    for (const ev of await Promise.all((res.chunk ?? []).map((raw) => decryptIfNeeded(client, roomId, raw)))) if (ev) edits.push(ev);
    if (!res.next_batch || !res.chunk?.length) break;
    from = res.next_batch;
  }
  return versionsFrom(roomId, original, edits);
}

/** The app's document: inline, or downloaded (and decrypted) when it was uploaded as media. */
export async function loadDocument(client: MatrixClient, card: AppCard): Promise<string> {
  const r = card.resource;
  if (r.html) return r.html;
  if (r.file && client.crypto) {
    const file = r.file as unknown as Parameters<NonNullable<MatrixClient["crypto"]>["decryptMedia"]>[0];
    return (await client.crypto.decryptMedia(file)).toString("utf8");
  }
  if (r.url) return (await client.downloadContent(r.url)).data.toString("utf8");
  throw new Error("The app's document can't be read.");
}
