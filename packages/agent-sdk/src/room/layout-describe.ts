// A room's layout in words, for an agent's model: each area's id (what the
// layout tools take), what it shows and where, as everyone in the room sees it.
import { showsHeader, W4, type LayoutArea, type LayoutNode, type RoomLayout } from "@w4/events";
import type { AgentCore } from "../core.js";
import { decryptIfNeeded, type RawEvent } from "../matrix/history.js";

export interface DescribedArea {
  id: string;
  kind: LayoutArea["kind"];
  /** The topic's first message, the app card, or the page event. */
  ref?: string;
  /** "the conversation", 'topic "Budget"', 'app "Shortlist"', "website https://…". */
  shows: string;
  header: boolean;
}

export interface DescribedLayout {
  /** null: no layout, just the conversation. */
  layout: RoomLayout | null;
  canEdit: boolean;
  areas: DescribedArea[];
  /** The tree, indented, with each part's share of the room. */
  text: string;
}

async function contentOf(core: AgentCore, roomId: string, eventId: string): Promise<Record<string, unknown> | null> {
  try {
    const ev = await decryptIfNeeded(core.client, roomId, (await core.client.getRawEvent(roomId, eventId)) as unknown as RawEvent);
    return ev?.content ?? null;
  } catch {
    return null;
  }
}

async function shows(core: AgentCore, roomId: string, a: LayoutArea): Promise<string> {
  if (a.kind === "chat" && !a.ref) return "the conversation";
  const c = a.ref ? await contentOf(core, roomId, a.ref) : null;
  if (a.kind === "chat") {
    const title = (c?.[W4.TOPIC_KEY] as { title?: string } | undefined)?.title;
    return title ? `topic "${title}" (topicEventId ${a.ref})` : `a topic (topicEventId ${a.ref})`;
  }
  if (a.kind === "app") {
    const title = (c?.[W4.APP_MSGTYPE] as { title?: string } | undefined)?.title;
    return `${title ? `app "${title}"` : "an app"} (appEventId ${a.ref})`;
  }
  return typeof c?.url === "string" ? `website ${c.url}` : "a website";
}

const pct = (part: number) => `${Math.round(part / 10)}%`;

export async function describeLayout(core: AgentCore, roomId: string): Promise<DescribedLayout> {
  const info = await core.rooms.info(roomId);
  const layout = info.layout;
  if (!layout) return { layout: null, canEdit: info.canEditLayout, areas: [], text: "No layout: just the conversation." };
  const areas: DescribedArea[] = [];
  const lines: string[] = [];
  const walk = async (n: LayoutNode, depth: number, share?: number) => {
    const pad = "  ".repeat(depth);
    const of = share === undefined ? "" : ` (${pct(share)})`;
    if (n.type === "split") {
      lines.push(`${pad}${n.dir === "row" ? "side by side" : "stacked"}${of}:`);
      for (const [i, c] of n.children.entries()) await walk(c, depth + 1, n.sizes[i]);
      return;
    }
    const d: DescribedArea = { id: n.id, kind: n.kind, ...(n.ref ? { ref: n.ref } : {}), shows: await shows(core, roomId, n), header: showsHeader(n) };
    areas.push(d);
    lines.push(`${pad}- area ${n.id}: ${d.shows}${n.header === false ? ", header hidden" : ""}${of}`);
  };
  await walk(layout.root, 0);
  return { layout, canEdit: info.canEditLayout, areas, text: lines.join("\n") };
}
