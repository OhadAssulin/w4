import { ChevronDown, ChevronRight, Inbox, Pin } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { pinnedEntries } from "@/core/pinned-order";
import { orderRecent, tabRecentKey } from "@/core/recent-order";
import { buildSections, type FolderSection as FolderSectionData } from "@/core/room-model";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useTheme } from "@/core/theme";
import { useSidebarDrag } from "@/stores/sidebar-drag";
import type { RoomSummary } from "@/core/types";
import type { OldWebTab } from "../../../../shared/ipc";
import { FolderSection } from "./FolderSection";
import { PinnedSection } from "./PinnedSection";
import { useCompact } from "./compact";
import { DragLayer } from "./drag/DragLayer";
import { RoomRow } from "./RoomRow";
import { WebRow } from "./WebRow";

type Entry = { kind: "room"; room: RoomSummary; ts: number } | { kind: "site"; tab: OldWebTab; ts: number };

/** Websites in this workspace: pinned ones, and open tabs to mix into Recent. */
function useSites(workspace: string) {
  const tabs = useOldWeb((s) => s.tabs);
  const activeId = useOldWeb((s) => (s.draft ? null : s.activeId));
  const onWeb = useUi((s) => s.view.type === "oldweb");
  return useMemo(() => {
    const here = tabs.filter((t) => t.workspace === workspace);
    return { pinned: here.filter((t) => t.pinned), open: here.filter((t) => !t.pinned), activeSite: onWeb ? activeId : null };
  }, [tabs, workspace, activeId, onWeb]);
}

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

/** While dragging: where to drop to pin, or to go back to Recent, when that part of the list is empty. */
function DropHint({ zone, children }: { zone: "pinned" | "recent"; children: React.ReactNode }) {
  const compact = useCompact();
  return (
    <div
      data-drop="zone"
      data-zone={zone}
      title={typeof children === "string" ? children : undefined}
      className="my-2 flex h-11 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-line text-[13px] text-muted"
    >
      {zone === "pinned" && <Pin size={13} strokeWidth={1.8} />}
      {compact ? (zone === "pinned" ? null : <Inbox size={14} strokeWidth={1.8} />) : children}
    </div>
  );
}

/** A run of folders (the pinned ones, or the rest): each moves up and down among its own run. */
function Folders({ list, active, onOpen }: { list: FolderSectionData[]; active: string | null; onOpen: (roomId: string) => void }) {
  return list.map((f, i) => <FolderSection key={f.folder.id} section={f} active={active} onOpen={onOpen} first={i === 0} last={i === list.length - 1} />);
}

export function RoomSections() {
  const { rooms, sidebar, loaded } = useRooms(useShallow((s) => ({ rooms: s.rooms, sidebar: s.sidebar, loaded: s.loaded })));
  const workspace = useUi((s) => s.workspace);
  const { modern } = useTheme();
  const compact = useCompact();
  // Websites live in the sidebar like conversations, in every theme: pinned with pins, open tabs among Recent.
  // (Section names are for a sidebar wide enough for words.)
  const label = !modern && !compact;
  const active = useUi((s) => activeRoomId(s.view));
  const go = useUi((s) => s.go);
  const [showArchived, setShowArchived] = useState(false);
  const dragging = useSidebarDrag((s) => s.item?.kind ?? null);
  const sections = useMemo(() => buildSections(Object.values(rooms), sidebar, workspace), [rooms, sidebar, workspace]);
  const sites = useSites(workspace);
  // Open websites sit among recent conversations, by when you last used them.
  // (Dragged into an order of your own: new ones above, the rest as you placed them.)
  const recent = useMemo<Entry[]>(
    () =>
      orderRecent(
        [
          ...sections.recent.map((room) => ({ kind: "room" as const, room, ts: room.lastTs })),
          ...sites.open.map((tab) => ({ kind: "site" as const, tab, ts: tab.lastActiveAt })),
        ].sort((a, b) => b.ts - a.ts),
        (e) => (e.kind === "room" ? e.room.roomId : tabRecentKey(e.tab.id)),
        sidebar.recent,
      ),
    [sections.recent, sites.open, sidebar.recent],
  );
  const open = useCallback((roomId: string) => go({ type: "room", roomId }), [go]);
  // Pinned, in your order: conversations, websites and folders mixed.
  const pinned = useMemo(
    () => pinnedEntries(sidebar.pinned, sections.pinned, sites.pinned, sections.pinnedFolders),
    [sidebar.pinned, sections.pinned, sites.pinned, sections.pinnedFolders],
  );
  if (!loaded && Object.keys(rooms).length === 0) return <SkeletonRows />;
  const empty = pinned.length + sections.folders.length + recent.length + sections.invites.length === 0;
  return (
    <div data-sidebar-scroll className={`scroll-thin min-h-0 flex-1 overflow-y-auto pb-3 ${compact ? "px-1.5" : "px-[13px]"} ${label ? "" : "space-y-0.5 pt-1"}`}>
      {sections.invites.length > 0 && (
        <>
          {label && <SectionLabel>Invites</SectionLabel>}
          {sections.invites.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} zone="invite" />
          ))}
        </>
      )}
      {pinned.length > 0 ? (
        <PinnedSection entries={pinned} active={active} activeSite={sites.activeSite} onOpen={open} label={label ? <SectionLabel icon={<Pin size={12} strokeWidth={1.8} />}>Pinned</SectionLabel> : null} />
      ) : (
        dragging && <DropHint zone="pinned">Drop here to pin it</DropHint>
      )}
      {sections.folders.length > 0 && (
        <div className={label ? "mb-2.5" : "mb-2"} data-drop="zone" data-zone="folders">
          <Folders list={sections.folders} active={active} onOpen={open} />
        </div>
      )}
      {recent.length > 0 ? (
        <div data-drop="zone" data-zone="recent" className={label ? "" : "space-y-0.5"}>
          {label && <SectionLabel>Recent</SectionLabel>}
          {recent.map((e) =>
            e.kind === "room" ? (
              <RoomRow key={e.room.roomId} room={e.room} active={e.room.roomId === active} onOpen={open} zone="recent" />
            ) : (
              <WebRow key={`site-${e.tab.id}`} tab={e.tab} active={e.tab.id === sites.activeSite} zone="recent" />
            ),
          )}
        </div>
      ) : (
        dragging && <DropHint zone="recent">{dragging === "folder" ? "Drop here to unpin it" : "Drop here to move it to Recent"}</DropHint>
      )}
      {empty && !compact && (
        <p className="px-[10px] pt-6 text-[13px] leading-[19px] text-muted">
          {workspace === "personal" ? "No conversations yet." : `Nothing in ${workspace === "work" ? "Work" : "Community"} yet.`} Start one
          with a friend or an agent — or move a conversation here from its options menu.
        </p>
      )}
      {sections.archived.length > 0 && (
        <div data-drop="zone" data-zone="archived" className={label ? "" : "space-y-0.5"}>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            title={`Archived (${sections.archived.length})`}
            className={`mt-3 flex h-8 items-center gap-1 text-[13px] text-muted hover:text-ink ${compact ? "mx-auto justify-center" : "px-[10px]"}`}
          >
            {showArchived ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {compact ? sections.archived.length : `Archived (${sections.archived.length})`}
          </button>
          {showArchived &&
            sections.archived.map((r) => <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} zone="archived" />)}
        </div>
      )}
      <DragLayer />
    </div>
  );
}
