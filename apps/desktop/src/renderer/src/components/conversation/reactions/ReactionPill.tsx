import { useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Popover } from "@/components/common/Popover";
import { reactorsOf, summarizeReactions } from "@/core/reactions";
import type { Reaction } from "@/core/types";
import { useSession } from "@/stores/session";
import { useReadOnly } from "../read-only";
import { react } from "./ReactionPicker";

function Reactors({ roomId, eventId, reactions, onClose }: { roomId: string; eventId: string; reactions: Reaction[]; onClose: () => void }) {
  const me = useSession((s) => s.userId) ?? "";
  const readOnly = useReadOnly();
  const [tab, setTab] = useState<string | null>(null);
  const total = summarizeReactions(reactions).total;
  const list = reactorsOf(reactions, me, tab ?? undefined);
  const tabs = [{ key: null, label: `All ${total}` }, ...reactions.map((r) => ({ key: r.key, label: `${r.key} ${r.count}` }))];
  return (
    <div className="w-[272px] overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_18px_44px_-16px_rgba(18,26,36,0.4)]">
      <div role="tablist" className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line-soft px-2 pt-2">
        {tabs.map((t) => (
          <button
            key={t.key ?? "all"}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`shrink-0 border-b-2 px-2 pb-2 text-[13px] font-medium whitespace-nowrap ${
              tab === t.key ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <ul className="scroll-thin max-h-[260px] overflow-y-auto p-1">
        {list.map((r) => (
          <li key={`${r.userId}-${r.key}`}>
            <button
              type="button"
              disabled={!r.mine || Boolean(readOnly)}
              onClick={() => {
                react(roomId, eventId, r.key, reactions);
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2 py-1.5 text-left enabled:hover:bg-hover"
            >
              <Avatar userId={r.userId} name={r.name} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-ink">{r.mine ? "You" : r.name}</span>
                {r.mine && <span className="block text-[12px] text-muted">Tap to remove</span>}
              </span>
              <span className="text-[20px] leading-none">{r.key}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * WhatsApp's pill on the bubble's bottom edge: top emojis and a count. Tap to see who reacted.
 * On your messages' side (the right for yours, the left for everyone else's).
 * `clearTime`: a bubble with its time inside, bottom-right: the pill hangs a little lower, under it.
 */
export function ReactionPill({ roomId, eventId, reactions, own, clearTime = false }: { roomId: string; eventId: string; reactions: Reaction[]; own: boolean; clearTime?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  if (!reactions.length) return null;
  const { top, total, mine } = summarizeReactions(reactions);
  return (
    <>
      <button
        type="button"
        aria-label={`${total} reaction${total === 1 ? "" : "s"}: ${top.join(" ")}. See who reacted`}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className={`absolute ${clearTime ? "-bottom-[20px]" : "-bottom-[15px]"} ${own ? "right-2.5" : "left-2.5"} z-[2] flex h-[26px] items-center gap-[1px] rounded-full border-2 border-bg px-[7px] text-[14px] leading-none shadow-[0_1px_3px_rgba(18,26,36,0.18)] ${
          // Yours among them: a light accent tint (your bubbles' solid colour would hide the count).
          mine ? "bg-lavender-card" : "bg-bubble-in"
        }`}
      >
        {top.map((k) => (
          <span key={k}>{k}</span>
        ))}
        {total > 1 && <span className="ml-1 text-[12px] font-medium text-muted">{total}</span>}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} side="below" align={own ? "end" : "start"} label="Reactions">
          <Reactors roomId={roomId} eventId={eventId} reactions={reactions} onClose={() => setAnchor(null)} />
        </Popover>
      )}
    </>
  );
}
