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
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { useTheme } from "@/core/theme";
import { useReadOnly } from "./read-only";
import { EditLayoutButton } from "@/components/layout/EditLayoutButton";

interface Props {
  room: RoomSummary;
  layout: Layout;
  hasApp: boolean;
  onLayout: (l: Layout) => void;
}

/** W4 / Dark: the conversation's face and name (members on click), calls on the right. */
function ModernHeader({ room }: { room: RoomSummary }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const readOnly = useReadOnly();
  return (
    // The name in the middle (back on the left, calls on the right), however wide each side is.
    <header className="drag grid h-[72px] shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-3 border-b border-line bg-header pr-6 pl-6 max-[700px]:h-[64px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-3">
      <div className="flex min-w-0 items-center">
        <BackButton />
      </div>
      <button
        type="button"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        aria-haspopup="dialog"
        aria-label={`${room.name}: members and details`}
        className="flex min-w-0 items-center justify-center gap-3 rounded-[12px] py-1 pr-2 pl-1 hover:bg-hover"
      >
        <RoomAvatar room={room} size={42} />
        <h1 className="truncate text-[19px] leading-[24px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h1>
      </button>
      <div className="flex min-w-0 items-center justify-end gap-3 max-[700px]:gap-2">
        <EditLayoutButton room={room} />
        {!readOnly && <CallButtons room={room} />}
      </div>
      {anchor && <MembersPopover room={room} anchor={anchor} onClose={() => setAnchor(null)} />}
    </header>
  );
}

export function ConversationHeader(props: Props) {
  const { modern } = useTheme();
  return modern ? <ModernHeader room={props.room} /> : <ClassicHeader {...props} />;
}

function ClassicHeader({ room, layout, hasApp, onLayout }: Props) {
  const readOnly = useReadOnly();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
  const set = useUi((s) => s.set);
  const phone = usePhone();
  // People first, then agents (as in "Maya, Noa").
  const joined = room.members.filter((m) => m.membership === "join").sort((a, b) => Number(a.isAgent) - Number(b.isAgent));
  const names = joined.map((m) => (m.isAgent ? m.name : firstName(m.name)));
  const invited = room.members.length - joined.length;
  const line = participantLine(names) + (invited > 0 && names.length < 3 ? ` · ${invited} invited` : "");
  return (
    // The name in the middle, as in the W4 header.
    <header className="drag grid h-[68px] shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-3 border-b border-line-soft bg-header pr-[30px] pl-[26px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-4">
      <div className="flex min-w-0 items-center">
        <BackButton />
      </div>
      <div className="flex min-w-0 items-center justify-center gap-2.5">
        <NamedIcon name={room.icon} size={20} className="shrink-0 text-muted max-[700px]:hidden" />
        <div className="flex min-w-0 flex-col items-center">
          <h1 className="max-w-full truncate text-[17px] leading-[22px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h1>
          <button
            type="button"
            onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
            className="mt-px flex max-w-full items-center gap-1.5 rounded-[5px] px-1 text-[13px] leading-[18px] text-muted hover:bg-hover hover:text-ink"
            aria-haspopup="dialog"
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${joined.length > 0 ? "bg-online" : "bg-faint"}`} />
            <span className="truncate">{room.typingNames.length > 0 ? <span className="text-accent">{room.preview}</span> : line}</span>
            <ChevronDown size={13} className="shrink-0" />
          </button>
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-3 max-[700px]:gap-2">
      <EditLayoutButton room={room} />
      {!readOnly && <CallButtons room={room} />}
      {/* With a layout, the room's areas replace the side panel (and its views). */}
      {(!phone || hasApp) && !room.layout && (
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
      {!phone && !readOnly && <IconButton
        label="Activity permissions and details"
        active={permissionsOpen}
        onClick={() => set({ permissionsOpen: !permissionsOpen })}
        className="ml-[14px] h-9 w-9"
      >
        <ShieldCheck size={21} strokeWidth={1.6} />
      </IconButton>}
      </div>
      {anchor && <MembersPopover room={room} anchor={anchor} onClose={() => setAnchor(null)} />}
    </header>
  );
}
