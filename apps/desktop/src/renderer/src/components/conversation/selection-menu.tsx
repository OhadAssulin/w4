// Right-click with text selected in the timeline: Copy, and Summarize when App AI can (docs/plan/ai/2-summaries.md).
// Inside one message it summarizes that part; across several, a transcript that keeps who wrote what.

import { Copy, Sparkles } from "lucide-react";
import { useState, type RefObject } from "react";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { useAi } from "@/core/ai/store";
import { selectedParts, selectionRange } from "@/core/ai/selection";
import { summarizeMessages, summarizeMessageText } from "@/core/ai/summarize";
import { useUi } from "@/stores/ui";

/** The timeline (its message list) a right-click happened in. */
export const timelineOf = (el: Element) => el.closest("[role='log']");

/**
 * Items for the selection inside `root`, or null when nothing is selected there. `eventId`: the message
 * right-clicked, when the selection is inside it only.
 */
export function selectionItems(roomId: string, root: Element | null, at: { x: number; y: number }): MenuItem[] | null {
  const range = selectionRange(root);
  if (!range || !root) return null;
  const text = range.toString().trim();
  const parts = selectedParts(range, root);
  const items: MenuItem[] = [
    { label: "Copy", icon: <Copy size={15} />, onSelect: () => void navigator.clipboard.writeText(text).then(() => useUi.getState().toast("Copied")) },
  ];
  if (useAi.getState().can("summaries") && parts.length) {
    const summarize = parts.length > 1 ? () => summarizeMessages(roomId, parts, at) : () => summarizeMessageText(roomId, parts[0]!.eventId, parts[0]!.text, at);
    items.push({ label: "Summarize", icon: <Sparkles size={15} />, onSelect: summarize });
  }
  return items;
}

/** More than one message is selected: the selection's own menu replaces a single message's. */
export function selectionSpansMessages(root: Element | null): boolean {
  const range = selectionRange(root);
  return Boolean(range && root && selectedParts(range, root).length > 1);
}

/** Right-click between bubbles while text is selected in the timeline (a bubble's own menu handles clicks on it). */
export function useSelectionMenu(roomId: string, list: RefObject<HTMLElement | null>) {
  const [menu, setMenu] = useState<{ at: DOMRect; items: MenuItem[] } | null>(null);
  const onContextMenu = (e: React.MouseEvent) => {
    if (e.defaultPrevented) return;
    const items = selectionItems(roomId, list.current, { x: e.clientX, y: e.clientY });
    if (!items) return;
    e.preventDefault();
    setMenu({ at: new DOMRect(e.clientX, e.clientY, 0, 0), items });
  };
  return { onContextMenu, menu: menu && <Menu anchor={menu.at} items={menu.items} onClose={() => setMenu(null)} width={200} /> };
}
