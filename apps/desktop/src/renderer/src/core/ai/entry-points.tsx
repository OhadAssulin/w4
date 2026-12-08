// App AI's conversation entries, for every menu that offers them: the title bar's menu (right-click, or a
// long-press on a phone), a sidebar row's menu and ⌘K. Each shows only when it can run (the gate).

import { Sparkles } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { shortcutHint } from "@/core/shortcuts";
import { catchUp, openAndCatchUp, summarizeConversation } from "./conversation";
import { useReadMarkers } from "./read-marker";
import { useAi } from "./store";

const icon = <Sparkles size={15} />;

/** The conversation you're in: Summarize conversation; Catch up, when there's something new. */
export function conversationAiItems(roomId: string): MenuItem[] {
  const ai = useAi.getState();
  const items: MenuItem[] = [];
  if (ai.can("summaries")) items.push({ label: "Summarize conversation", icon, hint: shortcutHint("summarize-conversation"), onSelect: () => summarizeConversation(roomId) });
  if (ai.can("catch-up") && (useReadMarkers.getState().byRoom[roomId]?.newCount ?? 0) > 0) items.push({ label: "Catch up", icon, onSelect: () => catchUp(roomId) });
  return items;
}

/** A sidebar row: Catch up opens the conversation and runs it. */
export function roomRowAiItems(roomId: string, unread: number): MenuItem[] {
  return useAi.getState().can("catch-up") && unread > 0 ? [{ label: "Catch up", icon, onSelect: () => openAndCatchUp(roomId) }] : [];
}
