// Changing a room's layout (docs/plan/room-layouts.md): publishing it, who may
// change it, a website area's page, and topics. The structure is room state (the
// homeserver checks who sends it); pages and topic names are encrypted events.
import {
  creatorsOf,
  layoutLevel,
  mayGrantLayout,
  layoutProblem,
  LAYOUT_EDIT_LEVEL,
  W4,
  withLayoutEditor,
  type PowerLevelsContent,
  type RoomLayout,
} from "@w4/events";
import { MatrixEvent } from "matrix-js-sdk";
import { mx } from "../matrix/client";
import { parseLayoutSite } from "../matrix/content";

type Content = Record<string, unknown>;
const sendState = (roomId: string, type: string, content: Content, key = "") =>
  (mx().sendStateEvent as unknown as (r: string, t: string, c: Content, k: string) => Promise<{ event_id: string }>)(roomId, type, content, key);
const sendEvent = (roomId: string, type: string, content: Content) =>
  (mx().sendEvent as unknown as (r: string, t: string, c: Content) => Promise<{ event_id: string }>)(roomId, type, content);

function powerLevels(roomId: string): PowerLevelsContent {
  const ev = mx().getRoom(roomId)?.currentState.getStateEvents("m.room.power_levels", "");
  return (ev?.getContent() ?? {}) as PowerLevelsContent;
}

/**
 * Rooms from before layouts have no w4.layout entry (the state default, 50, applies):
 * the first time someone who manages the room edits, it gets one (25, below moderator).
 */
async function ensureLayoutLevel(roomId: string): Promise<void> {
  const pl = powerLevels(roomId);
  if (pl.events?.[W4.LAYOUT] !== undefined) return;
  const create = mx().getRoom(roomId)?.currentState.getStateEvents("m.room.create", "");
  const creators = create ? creatorsOf({ sender: create.getSender(), content: create.getContent() }) : [];
  if (!mayGrantLayout(pl, mx().getSafeUserId(), creators)) return;
  await sendState(roomId, "m.room.power_levels", { ...pl, events: { ...(pl.events ?? {}), [W4.LAYOUT]: LAYOUT_EDIT_LEVEL } });
}

/** Everyone in the room sees this layout from now on. */
export async function publishLayout(roomId: string, layout: RoomLayout): Promise<void> {
  const problem = layoutProblem(layout);
  if (problem) throw new Error(`That layout isn't allowed: ${problem}.`);
  await ensureLayoutLevel(roomId);
  await sendState(roomId, W4.LAYOUT, layout as unknown as Content);
}

/** Back to just the conversation (empty content: no layout). */
export async function removeLayout(roomId: string): Promise<void> {
  await sendState(roomId, W4.LAYOUT, {});
}

/** Lets a person or an agent change the layout, or takes that back (admins and moderators keep theirs). */
export async function setLayoutEditor(roomId: string, userId: string, on: boolean): Promise<void> {
  const pl = powerLevels(roomId);
  await sendState(roomId, "m.room.power_levels", withLayoutEditor(pl, userId, on) as Content);
}

/** The level needed to change the layout here (for "who can edit"). */
export const layoutLevelOf = (roomId: string) => layoutLevel(powerLevels(roomId));

/** A website area's page, encrypted in the timeline; the area's ref points at it. Returns its event id. */
export async function shareSite(roomId: string, area: string, url: string, title?: string): Promise<string> {
  const content: Content = { area, url, ...(title ? { title: title.slice(0, 200) } : {}) };
  return (await sendEvent(roomId, W4.LAYOUT_SITE, content)).event_id;
}

/** Starts a topic: a message the chat area shows as a named thread. Returns its event id. */
export async function createTopic(roomId: string, title: string): Promise<string> {
  const name = title.trim().slice(0, 60);
  // A notice: people see it start the topic; agents don't answer notices.
  const content: Content = { msgtype: "m.notice", body: `Topic: ${name}`, [W4.TOPIC_KEY]: { title: name } };
  return (await sendEvent(roomId, "m.room.message", content)).event_id;
}

/** A topic's new name: an edit of the notice that started it (only its sender may edit it). */
export async function renameTopic(roomId: string, rootId: string, title: string): Promise<void> {
  const name = title.trim().slice(0, 60);
  const next: Content = { msgtype: "m.notice", body: `Topic: ${name}`, [W4.TOPIC_KEY]: { title: name } };
  await sendEvent(roomId, "m.room.message", { ...next, body: `* Topic: ${name}`, "m.new_content": next, "m.relates_to": { rel_type: "m.replace", event_id: rootId } });
}

/** A page event that isn't in the loaded timeline (older history): fetched and decrypted, then cached. */
const fetched = new Map<string, Promise<{ url: string; title?: string; sender: string } | null>>();
export function fetchSite(roomId: string, eventId: string): Promise<{ url: string; title?: string; sender: string } | null> {
  const key = `${roomId}|${eventId}`;
  let hit = fetched.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        const raw = await mx().fetchRoomEvent(roomId, eventId);
        const ev = new MatrixEvent(raw);
        await mx().decryptEventIfNeeded(ev);
        if (ev.getType() !== W4.LAYOUT_SITE) return null;
        const site = parseLayoutSite(ev.getContent());
        return site ? { url: site.url, ...(site.title ? { title: site.title } : {}), sender: ev.getSender() ?? "" } : null;
      } catch {
        return null;
      }
    })();
    fetched.set(key, hit);
  }
  return hit;
}
