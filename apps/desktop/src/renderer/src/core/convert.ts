// "Convert to inline UI": an agent answers with an app that replaces one of its
// own messages. The app shows where the message was and the text goes (never
// both). Pure (unit tested).
import type { AppItem, MessageItem, TimelineItem } from "./types";

/**
 * Puts each replacing app in the place of the message it replaces, when that
 * message is loaded and was sent by the app's sender (an agent can only
 * replace its own words). Otherwise the app stays where it was posted.
 */
export function applyReplacements(items: TimelineItem[]): TimelineItem[] {
  const candidates = new Map<string, AppItem>();
  for (const i of items) if (i.kind === "app" && i.replaces && !candidates.has(i.replaces)) candidates.set(i.replaces, i);
  if (!candidates.size) return items;
  const moved = new Map<string, AppItem>();
  for (const i of items) {
    const app = candidates.get(i.id);
    if (app && i.kind === "message" && i.senderId === app.senderId) moved.set(i.id, { ...app, ts: i.ts, replacedText: i.body });
  }
  if (!moved.size) return items;
  const movedApps = new Set([...moved.values()].map((a) => a.id));
  const out: TimelineItem[] = [];
  for (const i of items) {
    const app = moved.get(i.id);
    if (app) out.push(app);
    else if (!(i.kind === "app" && movedApps.has(i.id))) out.push(i);
  }
  return out;
}

/** How long a "Convert to inline UI" request shows as in progress. */
export const CONVERT_PENDING_MS = 3 * 60_000;

/** May this message be turned into a UI? An agent's own sent text, outside threads, if that agent supports it. */
export function canConvert(item: MessageItem, features: readonly string[] | undefined): boolean {
  return item.isAgent && !item.isMine && item.status === "sent" && !item.redacted && !item.attachment && !item.threadRoot && Boolean(features?.includes("convert_to_ui"));
}
