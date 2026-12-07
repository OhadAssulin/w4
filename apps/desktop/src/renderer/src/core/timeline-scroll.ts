// Where the timeline scrolls when its messages change. Pure (unit tested).

export interface ScrollMemory {
  /** You were at the latest message. */
  atBottom: boolean;
  /** Keys of the first and last message last time (null: none yet). */
  first: string | null;
  last: string | null;
}

export interface TimelineEnds {
  first: string | null;
  last: string | null;
  /** The last message is yours. */
  lastIsMine: boolean;
}

/**
 * "bottom": to the latest message (you were there, or you just sent one);
 * "keep": older messages loaded above, so stay on what you were reading;
 * "stay": leave it (you scrolled up and nothing of yours arrived).
 */
export type ScrollAction = "bottom" | "keep" | "stay";

export function scrollAction(before: ScrollMemory, now: TimelineEnds): ScrollAction {
  if (before.atBottom) return "bottom";
  if (before.first && now.first !== before.first) return "keep";
  // A message you just sent (a new last one), not every update while yours is the last.
  if (now.lastIsMine && now.last !== before.last) return "bottom";
  return "stay";
}
