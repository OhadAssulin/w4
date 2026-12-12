// Links to a W4 conversation, for agents' messages and apps: Matrix permalinks
// (https://matrix.to/#/<room>[/<event>]) and the desktop's w4://room/<id>.
// Opening one takes you to the conversation when you're in it (or invited);
// it never joins a room for you.

export interface ConversationTarget {
  /** "!…" (room v12 ids have no ":server" part). */
  roomId?: string;
  /** "#name:server", resolved by the client. */
  alias?: string;
  /** A message in it, to scroll to. */
  eventId?: string;
}

const ROOM_ID = /^![\w\-.~]+(:[^\s/?#]+)?$/;
const ALIAS = /^#[^\s:/?#]+:[^\s/?#]+$/;
const EVENT_ID = /^\$[\w\-.~+/=]+(:[^\s/?#]+)?$/;

/** A permalink to a conversation (or a message in it) that W4 opens in place. */
export function conversationLink(roomId: string, eventId?: string): string {
  const event = eventId ? `/${encodeURIComponent(eventId)}` : "";
  return `https://matrix.to/#/${encodeURIComponent(roomId)}${event}`;
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The conversation a link points at, or null (a website, a person's link, anything else). */
export function parseConversationLink(href: string): ConversationTarget | null {
  const raw = href.trim();
  let parts: string[];
  if (/^w4:\/\/room\//i.test(raw)) {
    parts = raw.slice("w4://room/".length).split(/[?#]/)[0]!.split("/").filter(Boolean).map(decode).slice(0, 1);
  } else if (/^https:\/\/matrix\.to\/#\//i.test(raw)) {
    // An event id may hold "/" (room v3), so only the first "/" splits room from event.
    const path = raw.slice(raw.indexOf("#/") + 2).split("?")[0]!;
    const cut = path.indexOf("/");
    parts = (cut < 0 ? [path] : [path.slice(0, cut), path.slice(cut + 1)]).filter(Boolean).map(decode);
  } else return null;
  const [first, second] = parts;
  if (!first) return null;
  const eventId = second && EVENT_ID.test(second) ? second : undefined;
  if (ROOM_ID.test(first)) return { roomId: first, ...(eventId ? { eventId } : {}) };
  if (ALIAS.test(first)) return { alias: first, ...(eventId ? { eventId } : {}) };
  return null;
}
