import { Ellipsis, SmilePlus } from "lucide-react";
import { useState } from "react";
import { Menu } from "@/components/common/Menu";
import type { MessageItem } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { messageMenuItems } from "./message-menu";
import { useReadOnly } from "./read-only";
import { ReactionPicker } from "./reactions/ReactionPicker";

/** Hover toolbar on desktop: react (WhatsApp's bar) and more actions. Phones use long-press. */
export function MessageActions({ roomId, item, placement }: { roomId: string; item: MessageItem; placement: "beside" | "top" }) {
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const phone = usePhone();
  const readOnly = useReadOnly();
  if (item.status !== "sent" || item.redacted || phone || readOnly) return null;
  const open = Boolean(menu || picker);
  const btn = "flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink";
  // Beside the bubble (W4/Dark) or floating on its top edge (Classic cards are full width).
  const where =
    placement === "beside"
      ? `top-1/2 -translate-y-1/2 ${item.isMine ? "right-full mr-1.5" : "left-full ml-1.5"}`
      : `-top-4 ${item.isMine ? "left-3" : "right-3"} rounded-full border border-line bg-surface p-0.5 shadow-[0_4px_12px_-6px_rgba(18,26,36,0.25)]`;
  return (
    <div
      className={`absolute ${where} z-10 flex items-center gap-0.5 ${
        open ? "opacity-100" : "opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100"
      } transition-opacity`}
    >
      <button type="button" aria-label="React" title="React" className={btn} onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}>
        <SmilePlus size={17} strokeWidth={1.7} />
      </button>
      <button type="button" aria-label="More actions" title="More" className={btn} onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}>
        <Ellipsis size={17} />
      </button>
      {picker && (
        <ReactionPicker
          roomId={roomId}
          eventId={item.id}
          reactions={item.reactions}
          anchor={picker}
          onClose={() => setPicker(null)}
          align={item.isMine ? "end" : "start"}
        />
      )}
      {menu && <Menu anchor={menu} items={messageMenuItems(roomId, item)} onClose={() => setMenu(null)} width={180} align={item.isMine ? "end" : "start"} />}
    </div>
  );
}
