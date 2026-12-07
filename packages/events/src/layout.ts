// Room layouts: a conversation split into areas, each a chat (the conversation or
// a topic in it), a website (everyone follows the editors) or an agent's app. The
// same for everyone in the room; changed only by people and agents with the
// permission (a power level, enforced by the homeserver). See docs/plan/room-layouts.md.
//  - w4.layout (state, state_key ""): the structure. Room state isn't end-to-end
//    encrypted, so it holds nothing private: area kinds and event ids.
//  - w4.layout.site (encrypted message): a website area's page. Its area's `ref`
//    points at the latest one, so everyone loads the page editors last moved it to.
//  - w4.topic (content key on a message): that message starts a topic (a named thread).
import { z } from "zod";
import { W4 } from "./types.js";

/** The power level that may change the layout: below moderator (50), so it grants nothing else. */
export const LAYOUT_EDIT_LEVEL = 25;
export const LAYOUT_LIMITS = { areas: 6, depth: 3, websites: 3 } as const;

export const AreaKind = z.enum(["chat", "website", "app"]);
export type AreaKind = z.infer<typeof AreaKind>;
export const SplitDir = z.enum(["row", "column"]);
export type SplitDir = z.infer<typeof SplitDir>;

const Id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

export interface LayoutArea {
  type: "area";
  id: string;
  kind: AreaKind;
  /** chat: a topic's root event (none: the conversation); app: the app card; website: its latest w4.layout.site. */
  ref?: string;
  /**
   * false: no header, set by an editor for everyone (a topic's or app's name, a website's
   * address bar), the area is all content. The conversation itself never has one.
   */
  header?: boolean;
}
export interface LayoutSplit {
  type: "split";
  id: string;
  /** row: side by side; column: stacked. */
  dir: SplitDir;
  /** Each child's share, in thousandths (Matrix events allow whole numbers only), summing to 1000. */
  sizes: number[];
  children: LayoutNode[];
}
export type LayoutNode = LayoutArea | LayoutSplit;

const AreaSchema = z.object({ type: z.literal("area"), id: Id, kind: AreaKind, ref: z.string().min(1).max(255).optional(), header: z.boolean().optional() });
export const LayoutNodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
  z.union([AreaSchema, z.object({ type: z.literal("split"), id: Id, dir: SplitDir, sizes: z.array(z.number().int().positive()).min(2).max(6), children: z.array(LayoutNodeSchema).min(2).max(6) })]),
);

/** State event w4.layout. `rev` goes up with every change (local sizes are kept per rev). */
export const RoomLayout = z
  .object({ version: z.literal(1), rev: z.number().int().min(0).default(0), root: LayoutNodeSchema })
  .superRefine((l, ctx) => {
    const problem = layoutProblem(l);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });
export type RoomLayout = z.infer<typeof RoomLayout>;

/** Encrypted message w4.layout.site: the page a website area shows. */
export const LayoutSite = z.object({
  area: Id,
  url: z.string().max(4096).regex(/^https?:\/\/\S+$/i),
  title: z.string().max(200).optional(),
});
export type LayoutSite = z.infer<typeof LayoutSite>;

/** Content key w4.topic on a message: it starts a topic, a named thread of the room. */
export const Topic = z.object({ title: z.string().trim().min(1).max(60) });
export type Topic = z.infer<typeof Topic>;

// ---- reading -----------------------------------------------------------------

export function layoutAreas(l: RoomLayout | null | undefined): LayoutArea[] {
  const out: LayoutArea[] = [];
  const walk = (n: LayoutNode) => (n.type === "area" ? out.push(n) : n.children.forEach(walk));
  if (l) walk(l.root);
  return out;
}

export const findArea = (l: RoomLayout, id: string) => layoutAreas(l).find((a) => a.id === id) ?? null;

/** Whether an area shows its header: the conversation never; the rest unless an editor hid it. */
export const showsHeader = (a: LayoutArea) => !(a.kind === "chat" && !a.ref) && a.header !== false;

function depth(n: LayoutNode): number {
  return n.type === "area" ? 0 : 1 + Math.max(...n.children.map(depth));
}

/** Why a layout isn't allowed (too many areas, too deep, a website or app without its ref…), or null. */
export function layoutProblem(l: { root: LayoutNode }): string | null {
  const areas = layoutAreas(l as RoomLayout);
  if (areas.length > LAYOUT_LIMITS.areas) return `at most ${LAYOUT_LIMITS.areas} areas`;
  if (depth(l.root) > LAYOUT_LIMITS.depth) return `splits nest at most ${LAYOUT_LIMITS.depth} deep`;
  if (areas.filter((a) => a.kind === "website").length > LAYOUT_LIMITS.websites) return `at most ${LAYOUT_LIMITS.websites} websites`;
  if (areas.some((a) => a.kind !== "chat" && !a.ref)) return "a website or app area needs what it shows";
  const ids = new Set<string>();
  const bad = (n: LayoutNode): string | null => {
    if (ids.has(n.id)) return `two parts are both "${n.id}"`;
    ids.add(n.id);
    if (n.type === "area") return null;
    if (n.sizes.length !== n.children.length) return "a split's sizes don't match its areas";
    for (const c of n.children) {
      const b = bad(c);
      if (b) return b;
    }
    return null;
  };
  return bad(l.root);
}

// ---- changing (pure: each returns a new layout, rev + 1) ----------------------

export function newPartId(prefix = "a"): string {
  return `${prefix}${Math.random().toString(36).slice(2, 9)}`;
}

/** Just the conversation, as rooms are without a layout. */
export function singleChatLayout(): RoomLayout {
  return { version: 1, rev: 0, root: { type: "area", id: "main", kind: "chat" } };
}

export const SIZE_TOTAL = 1000;

/** Whole thousandths summing to 1000, each at least 1 (from any positive weights or fractions). */
export function normalizeSizes(sizes: number[]): number[] {
  const safe = sizes.map((s) => (Number.isFinite(s) && s > 0 ? s : 1));
  const total = safe.reduce((a, b) => a + b, 0);
  const out = safe.map((s) => Math.max(1, Math.floor((s / total) * SIZE_TOTAL)));
  // What rounding left over goes to the largest part.
  const rest = SIZE_TOTAL - out.reduce((a, b) => a + b, 0);
  const big = out.indexOf(Math.max(...out));
  out[big] = (out[big] ?? 0) + rest;
  return out;
}

const bump = (l: RoomLayout, root: LayoutNode): RoomLayout => ({ ...l, rev: (l.rev ?? 0) + 1, root });

type AreaInput = Omit<LayoutArea, "type" | "id"> & { id?: string };
const areaNode = (id: string, a: Pick<LayoutArea, "kind" | "ref" | "header">): LayoutArea => ({ type: "area", id, kind: a.kind, ...(a.ref ? { ref: a.ref } : {}), ...(a.header === false ? { header: false } : {}) });

/** Children first, then the node itself; what `fn` returns isn't walked again. */
function mapNode(n: LayoutNode, fn: (n: LayoutNode) => LayoutNode): LayoutNode {
  if (n.type === "area") return fn(n);
  return fn({ ...n, children: n.children.map((c) => mapNode(c, fn)) });
}

/** Puts `area` next to `areaId`: beside it (row) or below it (column), taking half its room. */
export function splitArea(l: RoomLayout, areaId: string, dir: SplitDir, area: AreaInput, place: "after" | "before" = "after"): RoomLayout {
  const added = areaNode(area.id ?? newPartId(), area);
  const pair = (old: LayoutNode) => (place === "after" ? [old, added] : [added, old]);
  // Same direction as its split: a new sibling (sharing its slot), not a nested split.
  const root = mapNode(l.root, (n) => {
    if (n.type !== "split" || n.dir !== dir) return n;
    const i = n.children.findIndex((c) => c.type === "area" && c.id === areaId);
    if (i < 0) return n;
    const share = (n.sizes[i] ?? SIZE_TOTAL / n.children.length) / 2;
    const children = [...n.children.slice(0, i), ...pair(n.children[i]!), ...n.children.slice(i + 1)];
    const sizes = [...n.sizes.slice(0, i), share, share, ...n.sizes.slice(i + 1)];
    return { ...n, children, sizes: normalizeSizes(sizes) };
  });
  if (layoutAreas({ ...l, root }).some((a) => a.id === added.id)) return bump(l, root);
  const nested = mapNode(l.root, (n) => (n.type === "area" && n.id === areaId ? { type: "split", id: newPartId("s"), dir, sizes: [500, 500], children: pair(n) } : n));
  return bump(l, nested);
}

/** Takes an area out; its split gives the room to the rest (a split left with one part becomes that part). */
export function removeArea(l: RoomLayout, areaId: string): RoomLayout {
  if (layoutAreas(l).length <= 1) return l;
  const prune = (n: LayoutNode): LayoutNode | null => {
    if (n.type === "area") return n.id === areaId ? null : n;
    const kept: { child: LayoutNode; size: number }[] = [];
    n.children.forEach((c, i) => {
      const p = prune(c);
      if (p) kept.push({ child: p, size: n.sizes[i] ?? 1 });
    });
    if (kept.length === 0) return null;
    if (kept.length === 1) return kept[0]!.child;
    return { ...n, children: kept.map((k) => k.child), sizes: normalizeSizes(kept.map((k) => k.size)) };
  };
  return bump(l, prune(l.root) ?? singleChatLayout().root);
}

/** What an area shows (a topic, another app, a website's page…); its header setting stays. */
export function updateArea(l: RoomLayout, areaId: string, patch: { kind: AreaKind; ref?: string }): RoomLayout {
  return bump(l, mapNode(l.root, (n) => (n.type === "area" && n.id === areaId ? areaNode(n.id, { ...patch, header: n.header }) : n)));
}

/** Shows or hides an area's header, for everyone. */
export function setAreaHeader(l: RoomLayout, areaId: string, on: boolean): RoomLayout {
  return bump(l, mapNode(l.root, (n) => (n.type === "area" && n.id === areaId ? areaNode(n.id, { ...n, header: on }) : n)));
}

/** The starting sizes of one split (any positive weights; each part gets at least a tenth). */
export function setSplitSizes(l: RoomLayout, splitId: string, sizes: number[]): RoomLayout {
  const fit = () => {
    const total = sizes.reduce((a, b) => a + (b > 0 ? b : 0), 0) || 1;
    return normalizeSizes(sizes.map((s) => Math.max(total / 10, s > 0 ? s : 0)));
  };
  return bump(l, mapNode(l.root, (n) => (n.type === "split" && n.id === splitId && sizes.length === n.children.length ? { ...n, sizes: fit() } : n)));
}

/** Adds an area without saying where (agents, the phone editor): beside the others, sharing the room evenly. */
export function addArea(l: RoomLayout, area: AreaInput): RoomLayout {
  const added = areaNode(area.id ?? newPartId(), area);
  const root = l.root;
  if (root.type === "split" && root.dir === "row" && root.children.length < 4) {
    const children = [...root.children, added];
    return bump(l, { ...root, children, sizes: normalizeSizes(children.map(() => 1)) });
  }
  return bump(l, { type: "split", id: newPartId("s"), dir: "row", sizes: [600, 400], children: [root, added] });
}

/** Swaps what two areas show (the phone editor's reorder), keeping the shape. */
export function swapAreas(l: RoomLayout, a: string, b: string): RoomLayout {
  const A = findArea(l, a);
  const B = findArea(l, b);
  if (!A || !B || a === b) return l;
  // The header setting goes with what's shown.
  const as = (x: LayoutArea, from: LayoutArea): LayoutArea => areaNode(x.id, from);
  return bump(l, mapNode(l.root, (n) => (n.type !== "area" ? n : n.id === a ? as(n, B) : n.id === b ? as(n, A) : n)));
}

// ---- who may change it (Matrix power levels) ----------------------------------

export interface PowerLevelsContent {
  users?: Record<string, number>;
  users_default?: number;
  events?: Record<string, number>;
  state_default?: number;
  [key: string]: unknown;
}

/**
 * Room version 12+ (and the hydra test versions) make the room's creators all-powerful
 * without listing them in the power levels: pass them (creatorsOf) to the checks below.
 */
export function creatorsOf(create: { sender?: string | null; content?: Record<string, unknown> } | null | undefined): string[] {
  const v = String(create?.content?.room_version ?? "1");
  const privileged = /^org\.matrix\.hydra/.test(v) || (/^\d+$/.test(v) && Number(v) >= 12);
  if (!privileged || !create?.sender) return [];
  const more = create.content?.additional_creators;
  const extra = Array.isArray(more) ? more.filter((u): u is string => typeof u === "string") : [];
  return [create.sender, ...extra];
}

export const userLevel = (pl: PowerLevelsContent | null | undefined, userId: string, creators: readonly string[] = []) =>
  creators.includes(userId) ? Number.POSITIVE_INFINITY : (pl?.users?.[userId] ?? pl?.users_default ?? 0);

/**
 * Event power levels W4 rooms are created with (by the apps and by agents).
 * Synapse replaces the default events map, so the protective defaults are
 * spelled out. Creators add their own entries (an agent's delegation) on top.
 */
export const ROOM_STATE_LEVELS: Readonly<Record<string, number>> = {
  "m.room.power_levels": 100,
  "m.room.encryption": 100,
  "m.room.history_visibility": 100,
  "m.room.tombstone": 100,
  "m.room.server_acl": 100,
  "m.room.join_rules": 100,
  [W4.ROOM]: 0,
  [W4.AGENT_MODE]: 0,
  [W4.AGENT_CAPABILITIES]: 0,
  // An agent records whose it is here (keyed by its own id, so only it can write its own).
  [W4.AGENT_OWNER]: 0,
  [W4.MANDATE]: 0,
  // The room's layout: its creator, and whoever they let (below moderator).
  [W4.LAYOUT]: LAYOUT_EDIT_LEVEL,
  "m.room.name": 0,
  "m.room.topic": 0,
  "m.room.avatar": 0,
  // Calls (MatrixRTC): every member may announce they're in the call.
  "org.matrix.msc3401.call.member": 0,
};

/** The level that may send w4.layout (rooms from before layouts: the state default, 50). */
export const layoutLevel = (pl: PowerLevelsContent | null | undefined) => pl?.events?.[W4.LAYOUT] ?? pl?.state_default ?? 50;
export const mayEditLayout = (pl: PowerLevelsContent | null | undefined, userId: string, creators: readonly string[] = []) => userLevel(pl, userId, creators) >= layoutLevel(pl);
/** May give others the permission: whoever may change the power levels. */
export const mayGrantLayout = (pl: PowerLevelsContent | null | undefined, userId: string, creators: readonly string[] = []) =>
  userLevel(pl, userId, creators) >= (pl?.events?.["m.room.power_levels"] ?? pl?.state_default ?? 50);

/**
 * Power levels with `userId` able (or not) to change the layout. Granting raises
 * them to the layout level (never lowers anyone); revoking takes back only that
 * level (admins and moderators keep theirs). Adds the w4.layout entry if missing.
 */
export function withLayoutEditor(pl: PowerLevelsContent, userId: string, on: boolean): PowerLevelsContent {
  const events = { ...(pl.events ?? {}), [W4.LAYOUT]: pl.events?.[W4.LAYOUT] ?? LAYOUT_EDIT_LEVEL };
  const level = events[W4.LAYOUT]!;
  const users = { ...(pl.users ?? {}) };
  const now = userLevel(pl, userId);
  if (on && now < level) users[userId] = level;
  if (!on && now === level && level > (pl.users_default ?? 0)) delete users[userId];
  return { ...pl, events, users };
}
