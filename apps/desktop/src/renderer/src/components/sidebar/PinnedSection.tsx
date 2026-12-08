// Pinned, at the top of the sidebar: conversations, websites, app tabs and folders, in
// the order you set by dragging them (or a folder's Move up/down).
import type { ReactNode } from "react";
import type { PinnedEntry } from "@/core/pinned-order";
import { AppRow } from "./AppRow";
import { FolderSection } from "./FolderSection";
import { RoomRow } from "./RoomRow";
import { WebRow } from "./WebRow";

interface Props {
  entries: PinnedEntry[];
  active: string | null;
  activeSite: number | null;
  activeApp: string | null;
  onOpen: (roomId: string) => void;
  /** "Pinned" above it (the W4 and Dark themes). */
  label: ReactNode;
}

export function PinnedSection({ entries, active, activeSite, activeApp, onOpen, label }: Props) {
  return (
    <div className={label ? "mt-2.5" : "mt-2"} data-section="pinned" data-drop="zone" data-zone="pinned">
      {label}
      {entries.map((e, i) =>
        e.kind === "room" ? (
          <RoomRow key={e.key} room={e.room} active={e.room.roomId === active} onOpen={onOpen} zone="pinned" />
        ) : e.kind === "site" ? (
          <WebRow key={e.key} tab={e.tab} active={e.tab.id === activeSite} zone="pinned" />
        ) : e.kind === "app" ? (
          <AppRow key={e.key} app={e.app} active={e.app.eventId === activeApp} zone="pinned" />
        ) : (
          <FolderSection
            key={e.key}
            section={e.section}
            active={active}
            onOpen={onOpen}
            first={i === 0}
            last={i === entries.length - 1}
            pinned
          />
        ),
      )}
      {/* Pinned and the rest: a stronger line than the ones between rows. */}
      <div data-pinned-divider="" className={`h-[2px] rounded-full bg-ink/20 ${label ? "mt-[9px] mb-[13px]" : "mx-1 my-3"}`} />
    </div>
  );
}
