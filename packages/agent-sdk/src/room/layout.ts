// A room's layout, from the agent's side (docs/plan/room-layouts.md). An agent
// changes it only with the permission its owner (or the room's creator) gave it;
// the homeserver refuses it otherwise, and so does this, before asking.
// Websites and topics are encrypted events the layout points to: these write
// them the way the apps do (a w4.layout.site page, a "Topic: …" notice).
import {
  addArea,
  findArea,
  layoutAreas,
  LayoutSite,
  layoutProblem,
  newPartId,
  removeArea,
  setAreaHeader,
  singleChatLayout,
  splitArea,
  Topic,
  updateArea,
  W4,
  type LayoutArea,
  type RoomLayout,
  type SplitDir,
} from "@w4/events";
import type { AgentCore } from "../core.js";

export class LayoutPermissionError extends Error {
  constructor() {
    super("This agent may not change this room's layout. Someone who manages the room can allow it: in the members list, \"Can edit the layout\".");
    this.name = "LayoutPermissionError";
  }
}

/** The layout can't take it (at most 6 areas, 3 websites, 3 levels of splits) or the area isn't there. */
export class LayoutChangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LayoutChangeError";
  }
}

/** Where a new area goes. */
export interface PlaceOptions {
  /** Next to this area (its id, see describeLayout); default: beside the others. */
  beside?: string;
  /** With `beside`: "row" puts it to the right, "column" below. */
  dir?: SplitDir;
  /** false: no header (its name, a website's address bar), all content. */
  header?: boolean;
  /** Start a layout if the room has none (the conversation, with this beside it). */
  create?: boolean;
}

async function writable(core: AgentCore, roomId: string): Promise<RoomLayout | null> {
  const info = await core.rooms.info(roomId);
  if (!info.canEditLayout) throw new LayoutPermissionError();
  return info.layout;
}

const noArea = (areaId: string) => new LayoutChangeError(`There's no area "${areaId}" in this room's layout.`);

/** The room's layout, when it has the area `areaId` (and this agent may change it). */
async function layoutWith(core: AgentCore, roomId: string, areaId: string): Promise<RoomLayout> {
  const layout = await writable(core, roomId);
  if (!layout || !findArea(layout, areaId)) throw noArea(areaId);
  return layout;
}

/** `next`, when it's within the limits. */
function fits(next: RoomLayout): RoomLayout {
  const problem = layoutProblem(next);
  if (problem) throw new LayoutChangeError(`It doesn't fit: ${problem}.`);
  return next;
}

/** Replaces the room's layout (everyone sees it at once). */
export async function setRoomLayout(core: AgentCore, roomId: string, layout: RoomLayout): Promise<void> {
  await writable(core, roomId);
  const problem = layoutProblem(layout);
  if (problem) throw new LayoutChangeError(`That layout isn't allowed: ${problem}.`);
  await core.client.sendStateEvent(roomId, W4.LAYOUT, "", layout as unknown as Record<string, unknown>);
  core.rooms.invalidate(roomId);
}

/** Back to just the conversation, for everyone. */
export async function clearRoomLayout(core: AgentCore, roomId: string): Promise<void> {
  await writable(core, roomId);
  await core.client.sendStateEvent(roomId, W4.LAYOUT, "", {});
  core.rooms.invalidate(roomId);
}

/** The layout with the area added where asked, checked against the limits (nothing sent). */
function withArea(layout: RoomLayout, area: Pick<LayoutArea, "id" | "kind" | "ref">, opts: PlaceOptions): RoomLayout {
  const input = { ...area, ...(opts.header === false ? { header: false } : {}) };
  if (opts.beside && !findArea(layout, opts.beside)) throw noArea(opts.beside);
  return fits(opts.beside ? splitArea(layout, opts.beside, opts.dir ?? "row", input) : addArea(layout, input));
}

/** The layout to add to: the room's, or (with `create`) a new one; null: none and not creating. */
async function base(core: AgentCore, roomId: string, opts: PlaceOptions): Promise<RoomLayout | null> {
  const layout = await writable(core, roomId);
  return layout ?? (opts.create ? singleChatLayout() : null);
}

/** Like base, for areas that need a layout: throws when there's none (and not `create`). */
async function baseToAddTo(core: AgentCore, roomId: string, opts: PlaceOptions): Promise<RoomLayout> {
  const layout = await base(core, roomId, opts);
  if (!layout) throw new LayoutChangeError("This room has no layout yet: pass create to start one.");
  return layout;
}

/** An area whose content is sent first: checks it fits before anything is sent, sends it (`send` returns the ref), then places it. */
async function placeAfterSending(
  core: AgentCore,
  roomId: string,
  layout: RoomLayout,
  kind: LayoutArea["kind"],
  opts: PlaceOptions,
  send: (areaId: string) => Promise<string>,
): Promise<{ id: string; ref: string }> {
  const id = newPartId();
  withArea(layout, { id, kind, ref: "$check" }, opts);
  const ref = await send(id);
  await setRoomLayout(core, roomId, withArea(layout, { id, kind, ref }, opts));
  return { id, ref };
}

/**
 * Adds an area for a chat (a topic: `ref` = its first message), an app (`ref` = the
 * app card) or a website page (`ref` = a w4.layout.site event; see addWebsite).
 * Returns the new area's id; null when the room has no layout (and not `create`)
 * or it's already there. Throws LayoutChangeError when it doesn't fit.
 */
export async function placeArea(core: AgentCore, roomId: string, area: Pick<LayoutArea, "kind" | "ref">, opts: PlaceOptions = {}): Promise<string | null> {
  const layout = await base(core, roomId, opts);
  if (!layout) return null;
  if (area.ref && layoutAreas(layout).some((a) => a.ref === area.ref)) return null;
  const id = newPartId();
  await setRoomLayout(core, roomId, withArea(layout, { id, ...area }, opts));
  return id;
}

/**
 * Adds an area beside the others, only to a room that already has a layout (an
 * agent doesn't split a conversation nobody asked to split). False when there's
 * no layout, it's already there, or it doesn't fit.
 */
export async function addToRoomLayout(core: AgentCore, roomId: string, area: Pick<LayoutArea, "kind" | "ref">): Promise<boolean> {
  try {
    return Boolean(await placeArea(core, roomId, area));
  } catch (err) {
    if (err instanceof LayoutChangeError) return false;
    throw err;
  }
}

export async function removeFromRoomLayout(core: AgentCore, roomId: string, areaId: string): Promise<void> {
  const layout = await layoutWith(core, roomId, areaId);
  await setRoomLayout(core, roomId, removeArea(layout, areaId));
}

/** A website area's page: an encrypted event everyone in the room can read. Returns its id. */
async function sharePage(core: AgentCore, roomId: string, areaId: string, url: string, title?: string): Promise<string> {
  const page = LayoutSite.safeParse({ area: areaId, url, ...(title ? { title: title.slice(0, 200) } : {}) });
  if (!page.success) throw new LayoutChangeError(`"${url}" isn't a web address (http or https).`);
  return core.client.sendEvent(roomId, W4.LAYOUT_SITE, page.data);
}

/** A website everyone in the room follows (editors move it; see navigateWebsite). Returns the area's id. */
export async function addWebsite(core: AgentCore, roomId: string, url: string, opts: PlaceOptions & { title?: string } = {}): Promise<string> {
  const layout = await baseToAddTo(core, roomId, opts);
  const { id } = await placeAfterSending(core, roomId, layout, "website", opts, (areaId) => sharePage(core, roomId, areaId, url, opts.title));
  return id;
}

/** Shows a page in an area: a website area moves to it (everyone's view follows); another area becomes that website. */
export async function navigateWebsite(core: AgentCore, roomId: string, areaId: string, url: string, title?: string): Promise<void> {
  const layout = await layoutWith(core, roomId, areaId);
  fits(updateArea(layout, areaId, { kind: "website", ref: "$check" }));
  const ref = await sharePage(core, roomId, areaId, url, title);
  await setRoomLayout(core, roomId, updateArea(layout, areaId, { kind: "website", ref }));
}

/** Starts a topic (a named thread everyone's in) in an area of its own. */
export async function addTopic(core: AgentCore, roomId: string, title: string, opts: PlaceOptions = {}): Promise<{ areaId: string; topicEventId: string }> {
  const layout = await baseToAddTo(core, roomId, opts);
  const name = Topic.parse({ title: title.slice(0, 60) }).title;
  // A notice, like the apps': people see it start the topic; agents don't answer notices.
  const { id, ref } = await placeAfterSending(core, roomId, layout, "chat", opts, () =>
    core.client.sendEvent(roomId, "m.room.message", { msgtype: "m.notice", body: `Topic: ${name}`, [W4.TOPIC_KEY]: { title: name } }),
  );
  return { areaId: id, topicEventId: ref };
}

/** What an area shows instead (the conversation, a topic, an app, a page); where it is stays. */
export async function showInArea(core: AgentCore, roomId: string, areaId: string, what: Pick<LayoutArea, "kind" | "ref">): Promise<void> {
  const layout = await layoutWith(core, roomId, areaId);
  await setRoomLayout(core, roomId, updateArea(layout, areaId, what));
}

/** Shows or hides an area's header (its name, a website's address bar), for everyone. */
export async function setAreaHeaderIn(core: AgentCore, roomId: string, areaId: string, on: boolean): Promise<void> {
  const layout = await layoutWith(core, roomId, areaId);
  await setRoomLayout(core, roomId, setAreaHeader(layout, areaId, on));
}
