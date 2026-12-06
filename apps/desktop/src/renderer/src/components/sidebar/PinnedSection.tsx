// Pinned, at the top of the sidebar: conversations, websites and folders, in
// the order you set by dragging them (or a folder's Move up/down).
import type { ReactNode } from "react";
import { sidebarActions } from "@/core/matrix/sidebar";
import type { PinnedEntry } from "@/core/pinned-order";
import { FolderSection } from "./FolderSection";
import { runEdit } from "./folder-menus";
import { RoomRow } from "./RoomRow";
import { WebRow } from "./WebRow";

/** A pinned folder's "Move up/down": next to what's above or below it in Pinned. */
function movePinned(list: PinnedEntry[], folderId: string, i: number, by: -1 | 1): void {
  const other = list[i + by];
  if (!other) return;
  runEdit(sidebarActions.dropFolder(folderId, { kind: "pinned", at: other.key, after: by > 0 }, list.map((e) => e.key)));
}

interface Props {
  entries: PinnedEntry[];
  active: string | null;
  activeSite: number | null;
  onOpen: (roomId: string) => void;
  /** "Pinned" above it (the W4 and Dark themes). */
  label: ReactNode;
}

export function PinnedSection({ entries, active, activeSite, onOpen, label }: Props) {
  return (
    <div className={label ? "mt-2.5" : "mt-2"} data-section="pinned" data-drop="zone" data-zone="pinned">
      {label}
      {entries.map((e, i) =>
        e.kind === "room" ? (
          <RoomRow key={e.key} room={e.room} active={e.room.roomId === active} onOpen={onOpen} zone="pinned" />
        ) : e.kind === "site" ? (
          <WebRow key={e.key} tab={e.tab} active={e.tab.id === activeSite} zone="pinned" />
        ) : (
          <FolderSection
            key={e.key}
            section={e.section}
            active={active}
            onOpen={onOpen}
            first={i === 0}
            last={i === entries.length - 1}
            onMove={(by) => movePinned(entries, e.section.folder.id, i, by)}
          />
        ),
      )}
      <div className={`h-px bg-line ${label ? "mt-[7px] mb-[11px]" : "mx-2 my-2"}`} />
    </div>
  );
}
