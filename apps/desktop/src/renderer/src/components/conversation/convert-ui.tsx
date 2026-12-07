// "Convert to inline UI" on an agent's message: offered when the agent said it
// can (features: convert_to_ui). The agent builds a UI for the message and posts
// it in the message's place; until then the message says it's on its way.
import { LayoutTemplate } from "lucide-react";
import { create } from "zustand";
import type { MenuItem } from "@/components/common/Menu";
import { canConvert, CONVERT_PENDING_MS } from "@/core/convert";
import { agentRecord } from "@/core/identity";
import { requestConvert } from "@/core/matrix/messages";
import type { MessageItem } from "@/core/types";
import { useNow } from "@/hooks/useNow";
import { useUi } from "@/stores/ui";

/** Messages someone asked to convert, and when. */
const useConverting = create<{ at: Record<string, number> }>(() => ({ at: {} }));

export function convertMenuItems(roomId: string, item: MessageItem): MenuItem[] {
  const agent = agentRecord(item.senderId);
  if (!canConvert(item, agent?.features)) return [];
  const convert = () => {
    useConverting.setState((s) => ({ at: { ...s.at, [item.id]: Date.now() } }));
    requestConvert(roomId, item.senderId, item.id).catch(() => {
      useConverting.setState((s) => ({ at: { ...s.at, [item.id]: 0 } }));
      useUi.getState().toast("Couldn't reach the conversation. Check your connection.", "error");
    });
  };
  return [{ label: "Convert to inline UI", icon: <LayoutTemplate size={15} />, onSelect: convert }];
}

/** Under the message while its agent builds the UI that will replace it. */
export function ConvertingLine({ item }: { item: MessageItem }) {
  const at = useConverting((s) => s.at[item.id] ?? 0);
  // Only a message being converted keeps a clock (not every row in the conversation).
  return at ? <PendingLine at={at} senderName={item.senderName} /> : null;
}

function PendingLine({ at, senderName }: { at: number; senderName: string }) {
  const now = useNow(5_000);
  if (now - at > CONVERT_PENDING_MS) return null;
  return <p className="mt-1 animate-pulse px-1 text-[12px] text-muted">{senderName} is turning this into a UI…</p>;
}
