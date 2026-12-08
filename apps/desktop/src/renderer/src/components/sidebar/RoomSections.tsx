import { ChevronDown, ChevronRight, Inbox, Pin, Star } from "lucide-react";
import { isPhone } from "@/hooks/usePhone";
import { useCallback, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { buildSections } from "@/core/room-model";
import { shows, useFilterIn, type SidebarFilter } from "@/core/sidebar-filter";
import { sidebarLists } from "@/core/sidebar-lists";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useTheme } from "@/core/theme";
import { useSidebarDrag } from "@/stores/sidebar-drag";
import { AppRow } from "./AppRow";
import { FavoritesGrid } from "./FavoritesGrid";
import { FolderSection } from "./FolderSection";
import { PinnedSection } from "./PinnedSection";
import { useCompact } from "./compact";
import { DragLayer } from "./drag/DragLayer";
import { RoomRow } from "./RoomRow";
import { WebRow } from "./WebRow";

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

/** While dragging: where to drop for a favorite, to pin, or to go back to Recent, when that part of the list is empty. */
function DropHint({ zone, children }: { zone: "favorites" | "pinned" | "recent"; children: React.ReactNode }) {
  const compact = useCompact();
  return (
    <div
      data-drop="zone"
      data-zone={zone}
      title={typeof children === "string" ? children : undefined}
      className="my-2 flex h-11 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-line text-[13px] text-muted"
    >
      {zone === "pinned" && <Pin size={13} strokeWidth={1.8} />}
      {zone === "favorites" && <Star size={13} strokeWidth={1.8} />}
      {compact ? (zone === "recent" ? <Inbox size={14} strokeWidth={1.8} /> : null) : children}
    </div>
  );
}

/** Nothing to show (`filter`: with that filter on). */
function EmptyNote({ filter, workspace }: { filter: SidebarFilter; workspace: string }) {
  const text =
    filter === "apps"
      ? "No apps here yet. To make an agent's app a tab, choose “Add to sidebar” in its menu."
      : filter === "sites"
        ? `No websites here. Open one with ${isPhone() ? "Search" : "⌘T"}.`
        : filter === "chats"
          ? "No chats here yet. Start one with a friend or an agent."
          : `${workspace === "personal" ? "No conversations yet." : "Nothing in this profile yet."} Start one with a friend or an agent — or move a conversation here from its options menu.`;
  return <p className="px-[10px] pt-6 text-[13px] leading-[19px] text-muted">{text}</p>;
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
  // This device's websites: pinned ones in Pinned, open tabs among recent conversations (by when you last used them).
  const tabs = useOldWeb((s) => s.tabs);
  const activeId = useOldWeb((s) => (s.draft ? null : s.activeId));
  const activeSite = useUi((s) => s.view.type === "oldweb") ? activeId : null;
  const activeApp = useUi((s) => (s.view.type === "app" ? s.view.eventId : null));
  const lists = useMemo(() => sidebarLists(sections, sidebar, tabs, workspace), [sections, sidebar, tabs, workspace]);
  // The filter beside the profile's name: only chats (and their folders), apps or websites.
  const filter = useFilterIn(workspace);
  const favorites = lists.favorites.filter((e) => shows(filter, e.kind));
  const pinned = lists.pinned.filter((e) => shows(filter, e.kind));
  const recent = lists.recent.filter((e) => shows(filter, e.kind));
  const chats = shows(filter, "room");
  const [invites, folders, archived] = chats ? [sections.invites, sections.folders, sections.archived] : [[], [], []];
  const open = useCallback((roomId: string) => go({ type: "room", roomId }), [go]);
  if (!loaded && Object.keys(rooms).length === 0) return <SkeletonRows />;
  const empty = favorites.length + pinned.length + folders.length + recent.length + invites.length === 0;
  return (
    <div data-sidebar-scroll className={`scroll-thin min-h-0 flex-1 overflow-y-auto pb-3 ${compact ? "px-1.5" : "px-[13px]"} ${label ? "" : "space-y-0.5 pt-1"}`}>
      {favorites.length > 0 ? (
        <FavoritesGrid entries={favorites} active={active} activeSite={activeSite} activeApp={activeApp} onOpen={open} />
      ) : (
        dragging && dragging !== "folder" && <DropHint zone="favorites">Drop here for a favorite</DropHint>
      )}
      {invites.length > 0 && (
        <>
          {label && <SectionLabel>Invites</SectionLabel>}
          {invites.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} zone="invite" />
          ))}
        </>
      )}
      {pinned.length > 0 ? (
        <PinnedSection entries={pinned} active={active} activeSite={activeSite} activeApp={activeApp} onOpen={open} label={label ? <SectionLabel icon={<Pin size={12} strokeWidth={1.8} />}>Pinned</SectionLabel> : null} />
      ) : (
        dragging && <DropHint zone="pinned">Drop here to pin it</DropHint>
      )}
      {folders.length > 0 && (
        <div className={label ? "mb-2.5" : "mb-2"} data-drop="zone" data-zone="folders">
          {folders.map((f, i, list) => (
            <FolderSection key={f.folder.id} section={f} active={active} onOpen={open} first={i === 0} last={i === list.length - 1} />
          ))}
        </div>
      )}
      {recent.length > 0 ? (
        <div data-drop="zone" data-zone="recent" className={label ? "" : "space-y-0.5"}>
          {label && <SectionLabel>Recent</SectionLabel>}
          {recent.map((e) =>
            e.kind === "room" ? (
              <RoomRow key={e.room.roomId} room={e.room} active={e.room.roomId === active} onOpen={open} zone="recent" />
            ) : e.kind === "site" ? (
              <WebRow key={`site-${e.tab.id}`} tab={e.tab} active={e.tab.id === activeSite} zone="recent" />
            ) : (
              <AppRow key={e.key} app={e.app} active={e.app.eventId === activeApp} zone="recent" />
            ),
          )}
        </div>
      ) : (
        dragging && <DropHint zone="recent">{dragging === "folder" ? "Drop here to unpin it" : "Drop here to move it to Recent"}</DropHint>
      )}
      {empty && !compact && <EmptyNote filter={filter} workspace={workspace} />}
      {archived.length > 0 && (
        <div data-drop="zone" data-zone="archived" className={label ? "" : "space-y-0.5"}>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            title={`Archived (${archived.length})`}
            className={`mt-3 flex h-8 items-center gap-1 text-[13px] text-muted hover:text-ink ${compact ? "mx-auto justify-center" : "px-[10px]"}`}
          >
            {showArchived ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {compact ? archived.length : `Archived (${archived.length})`}
          </button>
          {showArchived &&
            archived.map((r) => <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={open} zone="archived" />)}
        </div>
      )}
      <DragLayer />
    </div>
  );
}
