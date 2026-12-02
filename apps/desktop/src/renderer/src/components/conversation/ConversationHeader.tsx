import { ChevronDown, LayoutGrid, MessageCircle, PanelRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/common/Button";
import { Segmented } from "@/components/common/Fields";
import { NamedIcon } from "@/components/common/Icon";
import { firstName, participantLine } from "@/core/format";
import type { RoomSummary } from "@/core/types";
import { useUi, type Layout } from "@/stores/ui";
import { CallButtons } from "@/components/calls/CallButtons";
import { BackButton } from "@/components/common/BackButton";
import { usePhone } from "@/hooks/usePhone";
import { MembersPopover } from "./MembersPopover";

interface Props {
  room: RoomSummary;
  layout: Layout;
  hasApp: boolean;
  onLayout: (l: Layout) => void;
}

export function ConversationHeader({ room, layout, hasApp, onLayout }: Props) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
  const set = useUi((s) => s.set);
  const phone = usePhone();
  // People first, then agents (as in "Maya, Scout").
  const joined = room.members.filter((m) => m.membership === "join").sort((a, b) => Number(a.isAgent) - Number(b.isAgent));
  const names = joined.map((m) => (m.isAgent ? m.name : firstName(m.name)));
  const invited = room.members.length - joined.length;
  const line = participantLine(names) + (invited > 0 && names.length < 3 ? ` · ${invited} invited` : "");
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-[#eae5ed] bg-header pr-[30px] pl-[26px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-4">
      <BackButton />
      <NamedIcon name={room.icon} size={20} className="shrink-0 text-muted max-[700px]:hidden" />
      <div className="min-w-0 flex-1 pl-0.5">
        <h1 className="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h1>
        <button
          type="button"
          onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
          className="-ml-1 mt-px flex items-center gap-1.5 rounded-[5px] px-1 text-[13px] leading-[18px] text-muted hover:bg-black/[0.04] hover:text-ink"
          aria-haspopup="dialog"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${joined.length > 0 ? "bg-online" : "bg-faint"}`} />
          {room.typingNames.length > 0 ? <span className="text-accent">{room.preview}</span> : line}
          <ChevronDown size={13} />
        </button>
      </div>
      <CallButtons room={room} />
      {(!phone || hasApp) && (
        <Segmented<Layout>
          value={hasApp ? layout : "chat"}
          onChange={onLayout}
          options={[
            { value: "chat", title: "Chat only (⌘1)", label: <MessageCircle size={16} strokeWidth={1.7} /> },
            ...(phone ? [] : [{ value: "split" as Layout, title: hasApp ? "Split view (⌘2)" : "Split view — no app open yet", label: <PanelRight size={16} strokeWidth={1.7} /> }]),
            { value: "app", title: hasApp ? "App focus (⌘3)" : "App focus — no app open yet", label: <LayoutGrid size={16} strokeWidth={1.7} /> },
          ]}
        />
      )}
      {!phone && <IconButton
        label="Activity permissions and details"
        active={permissionsOpen}
        onClick={() => set({ permissionsOpen: !permissionsOpen })}
        className="ml-[14px] h-9 w-9"
      >
        <ShieldCheck size={21} strokeWidth={1.6} />
      </IconButton>}
      {anchor && <MembersPopover room={room} anchor={anchor} onClose={() => setAnchor(null)} />}
    </header>
  );
}
