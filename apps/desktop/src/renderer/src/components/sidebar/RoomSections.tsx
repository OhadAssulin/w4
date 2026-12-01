import { ChevronDown, ChevronRight, Pin } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { buildSections } from "@/core/room-model";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";
import { RoomRow } from "./RoomRow";

function SectionLabel({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-1.5 px-[10px] text-[13px] text-muted">
      {icon}
      {children}
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-1 px-[11px] pt-2" aria-label="Loading conversations">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex h-[58px] items-center gap-3">
          <div className="skeleton h-5 w-5 rounded-md" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-2.5 w-36" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RoomSections() {
  const { rooms, sidebar, loaded } = useRooms(useShallow((s) => ({ rooms: s.rooms, sidebar: s.sidebar, loaded: s.loaded })));
  const workspace = useUi((s) => s.workspace);
  const active = useUi((s) => activeRoomId(s.view));
  const go = useUi((s) => s.go);
  const [showArchived, setShowArchived] = useState(false);
  const sections = useMemo(() => buildSections(Object.values(rooms), sidebar, workspace), [rooms, sidebar, workspace]);
  const open = useCallback((roomId: string) => go({ type: "room", roomId }), [go]);
  if (!loaded && Object.keys(rooms).length === 0) return <SkeletonRows />;
  const empty = sections.pinned.length + sections.recent.length + sections.invites.length === 0;
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-[13px] pb-3">
      {sections.invites.length > 0 && (
        <>
          <SectionLabel>Invites</SectionLabel>
          {sections.invites.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} />
          ))}
        </>
      )}
      {sections.pinned.length > 0 && (
        <div className="mt-2.5">
          <SectionLabel icon={<Pin size={12} strokeWidth={1.8} />}>Pinned</SectionLabel>
          {sections.pinned.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} />
          ))}
          <div className="mx-0 mt-[7px] mb-[11px] h-px bg-[#e0d9e6]" />
        </div>
      )}
      {sections.recent.length > 0 && (
        <>
          <SectionLabel>Recent</SectionLabel>
          {sections.recent.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} />
          ))}
        </>
      )}
      {empty && (
        <p className="px-[10px] pt-6 text-[13px] leading-[19px] text-muted">
          {workspace === "personal" ? "No conversations yet." : `Nothing in ${workspace === "work" ? "Work" : "Community"} yet.`} Start one
          with a friend or an agent — or move a conversation here from its options menu.
        </p>
      )}
      {sections.archived.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="mt-3 flex h-8 items-center gap-1 px-[10px] text-[13px] text-muted hover:text-ink"
          >
            {showArchived ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Archived ({sections.archived.length})
          </button>
          {showArchived &&
            sections.archived.map((r) => <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} />)}
        </>
      )}
    </div>
  );
}
