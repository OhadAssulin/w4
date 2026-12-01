import { Copy, Ellipsis, Heart, Pencil, Reply, Trash2 } from "lucide-react";
import { useState } from "react";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { redact, toggleReaction } from "@/core/matrix/messages";
import type { MessageItem } from "@/core/types";
import { useUi } from "@/stores/ui";
import { useComposerBus } from "./composer-bus";

const HEART = "❤️";

export function MessageActions({ roomId, item }: { roomId: string; item: MessageItem }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const hearted = item.reactions.find((r) => r.key === HEART && r.mine);
  if (item.status !== "sent" || item.redacted) return null;
  const items: MenuItem[] = [
    { label: "Reply", icon: <Reply size={15} />, onSelect: () => useComposerBus.getState().replyTo(roomId, item) },
    {
      label: "Copy text",
      icon: <Copy size={15} />,
      onSelect: () => void navigator.clipboard.writeText(item.body).then(() => useUi.getState().toast("Copied")),
    },
    ...(item.isMine && !item.attachment
      ? [{ label: "Edit", icon: <Pencil size={15} />, onSelect: () => useComposerBus.getState().edit(roomId, item) }]
      : []),
    ...(item.isMine
      ? [{ label: "Delete", icon: <Trash2 size={15} />, danger: true, divider: true, onSelect: () => void redact(roomId, item.id) }]
      : []),
  ];
  return (
    <div
      className={`absolute -top-3.5 ${item.isMine ? "left-3" : "right-3"} z-10 flex items-center gap-0.5 rounded-[8px] border border-line bg-surface p-0.5 shadow-[0_4px_12px_-6px_rgba(37,25,52,0.25)] ${
        anchor ? "opacity-100" : "opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100"
      } transition-opacity`}
    >
      <button
        type="button"
        aria-label={hearted ? "Remove heart" : "Heart"}
        title="Heart"
        onClick={() => void toggleReaction(roomId, item.id, HEART, hearted?.myEventId ?? null)}
        className={`flex h-6 w-6 items-center justify-center rounded-[6px] hover:bg-lavender-card ${hearted ? "text-[#d0566c]" : "text-muted"}`}
      >
        <Heart size={14} fill={hearted ? "currentColor" : "none"} />
      </button>
      <button
        type="button"
        aria-label="More actions"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className="flex h-6 w-6 items-center justify-center rounded-[6px] text-muted hover:bg-lavender-card"
      >
        <Ellipsis size={14} />
      </button>
      {anchor && <Menu anchor={anchor} items={items} onClose={() => setAnchor(null)} width={180} align={item.isMine ? "start" : "end"} />}
    </div>
  );
}
