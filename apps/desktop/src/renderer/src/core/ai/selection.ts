// Text selected in the timeline, per message: which bubbles the selection covers and the part of each, so a
// summary keeps who wrote what and can cite each message.

export interface SelectedPart {
  eventId: string;
  text: string;
}

/** The current selection, if it's inside `root` and not empty. */
export function selectionRange(root?: Element | null): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (root && !root.contains(range.commonAncestorContainer)) return null;
  return range.toString().trim() ? range : null;
}

/** The bubbles (elements with data-event) the range touches, oldest first, with the selected part of each. */
export function selectedParts(range: Range, root: ParentNode = document): SelectedPart[] {
  const parts: SelectedPart[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("[data-event]")) {
    if (!range.intersectsNode(el)) continue;
    // The text area only: not the sender's name, the time or the reactions.
    const body = el.querySelector(".prose-msg") ?? el;
    const part = document.createRange();
    part.selectNodeContents(body);
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
    const text = part.collapsed ? "" : part.toString().trim();
    if (text && el.dataset.event) parts.push({ eventId: el.dataset.event, text });
  }
  return parts;
}

/** The selection's parts when it covers more than one message (else null: one message's own menu handles it). */
export function multiMessageSelection(root?: Element | null): SelectedPart[] | null {
  const range = selectionRange(root);
  if (!range) return null;
  const parts = selectedParts(range, root ?? document);
  return parts.length > 1 ? parts : null;
}
