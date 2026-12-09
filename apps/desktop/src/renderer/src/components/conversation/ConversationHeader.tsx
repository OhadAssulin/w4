import { ChevronDown, LayoutGrid, MessageCircle, PanelRight, Rows2, ShieldCheck } from "lucide-react";
import { conversationAiItems } from "@/core/ai/entry-points";
import { useState } from "react";
import { IconButton } from "@/components/common/Button";
import { Segmented } from "@/components/common/Fields";
import { NamedIcon } from "@/components/common/Icon";
import { firstName, participantLine } from "@/core/format";
import { isGroupKind } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { useUi, type Layout } from "@/stores/ui";
import { BackButton } from "@/components/common/BackButton";
import { usePhone } from "@/hooks/usePhone";
import { MembersPopover } from "./MembersPopover";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { useTheme } from "@/core/theme";
import { useReadOnly } from "./read-only";
import { TitleBarFrame } from "./TitleBarFrame";
import { HeaderActions } from "./HeaderActions";
import { renameItems } from "@/components/sidebar/folder-menus";

interface Props {
  room: RoomSummary;
  layout: Layout;
  hasApp: boolean;
  onLayout: (l: Layout) => void;
}

/** W4 / Dark: the conversation's face and name (members on click) on the left; pin, full screen, calls on the right. */
function ModernHeader({ room }: { room: RoomSummary }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const group = isGroupKind(room.kind);
  const who = participants(room);
  const line = !group ? null : room.typingNames.length > 0 ? room.previewPlain : who && who !== room.name ? who : null;
  return (
    <header className="drag flex h-[72px] shrink-0 items-center gap-3 border-b border-line bg-header pr-6 pl-6 max-[700px]:h-[64px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-3">
      <BackButton />
      <button
        type="button"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        aria-haspopup="dialog"
        aria-label={`${room.name}: members and details`}
        className="-ml-1 flex min-w-0 items-center gap-3 rounded-[12px] py-1 pr-2 pl-1 hover:bg-hover"
      >
        <RoomAvatar room={room} size={42} />
        <span className="min-w-0 text-left">
          <h1 className="truncate text-[19px] leading-[24px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h1>
          {/* A named group: who's in it, smaller, under its name (or who's typing). */}
          {line && (
            <span className={`block truncate text-[13px] leading-[17px] ${room.typingNames.length > 0 ? "text-accent" : "text-muted"}`} data-participants="">
              {line}
            </span>
          )}
        </span>
      </button>
      <span className="flex-1" />
      <HeaderActions room={room} />
      {anchor && <MembersPopover room={room} anchor={anchor} onClose={() => setAnchor(null)} />}
    </header>
  );
}

export function ConversationHeader(props: Props) {
  const { modern } = useTheme();
  // Docked or undocked (right-click it to choose).
  // The title bar's menu: App AI's conversation items (when they can run), then Rename.
  return <TitleBarFrame items={() => [...conversationAiItems(props.room.roomId), ...renameItems(props.room)]}>{modern ? <ModernHeader room={props.room} /> : <ClassicHeader {...props} />}</TitleBarFrame>;
}

/** Who's in it, people first, then agents ("Maya, Ben, Noa"), and how many are invited. */
function participants(room: RoomSummary): string {
  const joined = room.members.filter((m) => m.membership === "join").sort((a, b) => Number(a.isAgent) - Number(b.isAgent));
  const names = joined.map((m) => (m.isAgent ? m.name : firstName(m.name)));
  const invited = room.members.length - joined.length;
  if (!names.length) return invited > 0 ? `${invited} invited` : "Just you";
  return participantLine(names) + (invited > 0 && names.length < 3 ? ` · ${invited} invited` : "");
}

function ClassicHeader({ room, layout, hasApp, onLayout }: Props) {
  const readOnly = useReadOnly();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
  const set = useUi((s) => s.set);
  const phone = usePhone();
  const joined = room.members.filter((m) => m.membership === "join");
  const line = participants(room);
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-line-soft bg-header pr-[30px] pl-[26px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-4">
      <BackButton />
      <NamedIcon name={room.icon} size={20} className="shrink-0 text-muted max-[700px]:hidden" />
      <div className="min-w-0 flex-1 pl-0.5">
        <h1 className="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h1>
        <button
          type="button"
          onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
          className="-ml-1 mt-px flex max-w-full items-center gap-1.5 rounded-[5px] px-1 text-[13px] leading-[18px] text-muted hover:bg-hover hover:text-ink"
          aria-haspopup="dialog"
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${joined.length > 0 ? "bg-online" : "bg-faint"}`} />
          <span className="truncate">{room.typingNames.length > 0 ? <span className="text-accent">{room.preview}</span> : line}</span>
          <ChevronDown size={13} className="shrink-0" />
        </button>
      </div>
      <HeaderActions room={room} />
      {/* With a layout, the room's areas replace the side panel (and its views). */}
      {(!phone || hasApp) && !room.layout && (
        <Segmented<Layout>
          value={hasApp ? layout : "chat"}
          onChange={onLayout}
          options={[
            { value: "chat", title: "Chat only (⌘1)", label: <MessageCircle size={16} strokeWidth={1.7} /> },
            // A phone splits top and bottom (PhoneSplit).
            { value: "split", title: hasApp ? (phone ? "The app and the chat" : "Split view (⌘2)") : "Split view — no app open yet", label: phone ? <Rows2 size={16} strokeWidth={1.7} /> : <PanelRight size={16} strokeWidth={1.7} /> },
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
      {anchor && <MembersPopover room={room} anchor={anchor} onClose={() => setAnchor(null)} />}
    </header>
  );
}
