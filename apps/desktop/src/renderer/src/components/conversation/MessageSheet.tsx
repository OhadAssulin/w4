// Long-press on a phone (WhatsApp): the message stays lit while everything else
// dims, the reaction bar sits above it and its actions below.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { useLongPress } from "@/hooks/useLongPress";
import { usePhone } from "@/hooks/usePhone";
import { summarizeReactions } from "@/core/reactions";
import type { Reaction } from "@/core/types";
import { useReadOnly } from "./read-only";
import { selectionItems, selectionSpansMessages, timelineOf } from "./selection-menu";
import { EmojiPicker } from "./reactions/EmojiPicker";
import { ReactionBar } from "./reactions/ReactionBar";
import { react } from "./reactions/ReactionPicker";

interface Props {
  roomId: string;
  eventId: string;
  reactions: Reaction[];
  rect: DOMRect;
  own: boolean;
  items: MenuItem[];
  onClose: () => void;
}

const BAR_H = 46;
const ITEM_H = 44;

export function MessageSheet({ roomId, eventId, reactions, rect, own, items, onClose }: Props) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const pick = (key: string) => {
    react(roomId, eventId, key, reactions);
    onClose();
  };
  const vh = window.innerHeight;
  const menuH = items.length * ITEM_H + 8;
  const barTop = Math.max(56, rect.top - BAR_H - 10);
  const menuTop = Math.min(Math.max(rect.bottom + 10, barTop + BAR_H + 10), vh - menuH - 24);
  const side = own ? { right: Math.max(10, window.innerWidth - rect.right) } : { left: Math.max(10, rect.left) };
  const mine = summarizeReactions(reactions).mine;
  return createPortal(
    <div className="fixed inset-0 z-[70]" onClick={(e) => e.target === e.currentTarget && onClose()} role="presentation">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed rounded-[18px] transition-shadow"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, boxShadow: "0 0 0 200vmax rgb(10 14 20 / 0.42)" }}
      />
      {full ? (
        <div className="animate-pop pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+12px)] flex justify-center">
          <div className="pointer-events-auto">
            <EmojiPicker mine={mine} onPick={pick} autoFocus={false} />
          </div>
        </div>
      ) : (
        <>
          <div className="animate-pop fixed" style={{ top: barTop, ...side }}>
            <ReactionBar mine={mine} onPick={pick} onMore={() => setFull(true)} />
          </div>
          {items.length > 0 && (
            <div
              role="menu"
              className="animate-pop fixed w-[220px] overflow-hidden rounded-[14px] border border-line bg-surface p-1 shadow-[0_18px_44px_-16px_rgba(18,26,36,0.45)]"
              style={{ top: menuTop, ...side }}
            >
              {items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[16px] active:bg-hover ${
                    item.divider ? "mt-1 border-t border-line-soft" : ""
                  } ${item.danger ? "text-danger" : "text-ink"}`}
                >
                  <span className="flex-1">{item.label}</span>
                  <span className={item.danger ? "text-danger" : "text-muted"}>{item.icon}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}

/** Long-press (phones) opens the sheet for the pressed bubble; right-click (desktop) the same actions at the cursor. */
export function useMessageSheet(opts: Omit<Props, "rect" | "onClose"> & { enabled: boolean }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [menu, setMenu] = useState<{ at: DOMRect; items: MenuItem[] } | null>(null);
  const phone = usePhone();
  const readOnly = useReadOnly();
  const press = useLongPress((el) => setRect(el.getBoundingClientRect()));
  const { enabled, ...rest } = opts;
  const on = enabled && !readOnly;
  const onContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    const root = timelineOf(e.currentTarget) ?? e.currentTarget;
    const at = { x: e.clientX, y: e.clientY };
    // Text selected here (or across messages): Copy and Summarize come first, then this message's actions,
    // unless the selection covers several messages (then only the selection's).
    const across = selectionSpansMessages(root);
    const selection = selectionInBubble(e.currentTarget) || across ? selectionItems(rest.roomId, root, at) : null;
    const items = selection ? (across ? selection : [...selection, ...rest.items]) : rest.items;
    if (items.length === 0) return;
    e.preventDefault();
    setMenu({ at: new DOMRect(e.clientX, e.clientY, 0, 0), items });
  };
  return {
    bind: on ? (phone ? press : { onContextMenu }) : {},
    sheet: rect ? (
      <MessageSheet {...rest} rect={rect} onClose={() => setRect(null)} />
    ) : menu ? (
      <Menu anchor={menu.at} items={menu.items} onClose={() => setMenu(null)} width={200} />
    ) : null,
  };
}

/** Text is selected inside this message. */
function selectionInBubble(el: HTMLElement): boolean {
  const sel = window.getSelection();
  return Boolean(sel?.toString().trim() && sel.anchorNode && el.contains(sel.anchorNode));
}
