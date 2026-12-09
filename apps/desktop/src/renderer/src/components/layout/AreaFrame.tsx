// One area of a room layout: its name, what it shows, and (while you edit the
// layout) the controls to change it, split it, hide its header or take it out.
// The name bar is for topics and apps (unless an editor hid it): the conversation
// needs none, and a website's header is its address bar (WebsiteArea).
import { newPartId, removeArea, showsHeader, splitArea, updateArea, type LayoutArea } from "@w4/events";
import { AppWindow, Columns2, Globe, Hash, MessageCircle, Pencil, Rows2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/common/Button";
import { areaTitle } from "@/core/layout/layout-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { updateDraft } from "@/stores/layout-edit";
import { AreaPicker, type AreaChoice } from "./AreaPicker";
import { HeaderToggle } from "./HeaderToggle";
import { AppArea } from "./areas/AppArea";
import { ChatArea } from "./areas/ChatArea";
import { WebsiteArea } from "./areas/WebsiteArea";

const ICONS = { chat: MessageCircle, website: Globe, app: AppWindow };

export function AreaFrame({ room, timeline, area, editing, single, pickNow, onPicked }: { room: RoomSummary; timeline: RoomTimeline; area: LayoutArea; editing: boolean; single: boolean; pickNow?: boolean; onPicked?: (newArea?: string) => void }) {
  const title = areaTitle(area, timeline);
  const Icon = area.kind === "chat" && area.ref ? Hash : ICONS[area.kind];
  const bar = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  useEffect(() => {
    // An area just made by a split: its picker opens by itself.
    const button = bar.current?.querySelector("[data-change]");
    if (editing && pickNow && button) setAnchor(button.getBoundingClientRect());
  }, [editing, pickNow]);
  const pick = (c: AreaChoice) => {
    updateDraft(room.roomId, (l) => updateArea(l, area.id, c));
    setAnchor(null);
    onPicked?.();
  };
  const split = (dir: "row" | "column") => {
    const id = newPartId();
    updateDraft(room.roomId, (l) => splitArea(l, area.id, dir, { id, kind: "chat" }));
    onPicked?.(id);
  };
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-bg" aria-label={`${title} area`} data-area={area.id} data-area-app={area.kind === "app" ? area.ref : undefined}>
      {(editing || (!single && showsHeader(area) && area.kind !== "website")) && (
        <div ref={bar} className={`flex h-9 shrink-0 items-center gap-2 border-b border-line-soft px-3 ${editing ? "bg-lavender-card" : "bg-header"}`}>
          <Icon size={14} className="shrink-0 text-accent-icon" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">{title}</span>
          {editing && (
            <>
              <IconButton data-change="" label={`Change what ${title} shows`} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Split ${title} right`} onClick={() => split("row")}>
                <Columns2 size={14} />
              </IconButton>
              <IconButton label={`Split ${title} down`} onClick={() => split("column")}>
                <Rows2 size={14} />
              </IconButton>
              <HeaderToggle roomId={room.roomId} area={area} title={title} />
              {!single && (
                <IconButton label={`Remove ${title}`} onClick={() => updateDraft(room.roomId, (l) => removeArea(l, area.id))}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </>
          )}
        </div>
      )}
      {editing && area.kind === "website" ? (
        // A native page would cover the editing controls: a stand-in while you edit.
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-surface text-[13px] text-muted">
          <Globe size={22} className="text-accent-icon" />
          {title}
        </div>
      ) : area.kind === "chat" ? (
        <ChatArea room={room} timeline={timeline} area={area} title={title} />
      ) : area.kind === "app" ? (
        <AppArea room={room} timeline={timeline} area={area} />
      ) : (
        <WebsiteArea room={room} timeline={timeline} area={area} title={title} />
      )}
      {anchor && <AreaPicker room={room} timeline={timeline} areaId={area.id} current={{ kind: area.kind, ...(area.ref ? { ref: area.ref } : {}) }} anchor={anchor} onPick={pick} onClose={() => (setAnchor(null), onPicked?.())} />}
    </section>
  );
}
