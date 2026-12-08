// The apps open in a conversation's side panel, as tabs. Each keeps its place
// when you switch; × closes one. The rest (the conversation's other apps, what
// you can do with one) is in the panel's menu (AppMenu), so the tabs get the room.
import { X } from "lucide-react";
import { NamedIcon } from "@/components/common/Icon";
import type { AppItem } from "@/core/types";
import { useUi } from "@/stores/ui";

interface Props {
  roomId: string;
  tabs: AppItem[];
  active: AppItem;
}

function Tab({ roomId, item, on }: { roomId: string; item: AppItem; on: boolean }) {
  const ui = useUi.getState;
  const close = () => ui().closeAppTab(roomId, item.id);
  return (
    <div
      role="presentation"
      onAuxClick={(e) => e.button === 1 && close()}
      className={`group flex h-8 min-w-[96px] max-w-[210px] shrink items-center rounded-[8px] pr-1 pl-2.5 text-[13.5px] transition-colors ${
        on ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--w4-line-soft)]" : "text-muted hover:bg-hover hover:text-ink"
      }`}
    >
      <button
        type="button"
        role="tab"
        aria-selected={on}
        title={item.card.title}
        onClick={() => ui().openAppIn(roomId, item.id)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        <NamedIcon name={item.card.icon} size={14} className="shrink-0" />
        <span className="truncate">{item.card.title}</span>
      </button>
      <button
        type="button"
        aria-label={`Close ${item.card.title}`}
        onClick={close}
        className={`ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink ${on ? "" : "opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus:opacity-100"}`}
      >
        <X size={13} strokeWidth={1.8} />
      </button>
    </div>
  );
}

/** Two or more apps (with one, the panel has no tab bar at all). */
export function AppTabs({ roomId, tabs, active }: Props) {
  return (
    <div role="tablist" aria-label="Apps in the side panel" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
      {tabs.map((t) => (
        <Tab key={t.id} roomId={roomId} item={t} on={t.id === active.id} />
      ))}
    </div>
  );
}
