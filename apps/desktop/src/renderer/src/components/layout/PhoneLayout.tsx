// A room layout on a phone: one area at a time, as tabs along the top (swipe or
// tap between them). Editing is a list (add, change, remove, reorder); splitting
// side by side is for wider screens.
import { addArea, layoutAreas, removeArea, swapAreas, updateArea, type LayoutArea, type RoomLayout } from "@w4/events";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button, IconButton } from "@/components/common/Button";
import { areaTitle } from "@/core/layout/layout-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { updateDraft } from "@/stores/layout-edit";
import { AreaFrame } from "./AreaFrame";
import { HeaderToggle } from "./HeaderToggle";
import { AreaPicker, type AreaChoice } from "./AreaPicker";
import { EditBar } from "./EditBar";

function Tabs({ areas, timeline, active, onSelect }: { areas: LayoutArea[]; timeline: RoomTimeline; active: number; onSelect: (i: number) => void }) {
  return (
    <div role="tablist" aria-label="Areas" className="scroll-thin flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-line-soft bg-header px-2">
      {areas.map((a, i) => (
        <button
          key={a.id}
          type="button"
          role="tab"
          aria-selected={i === active}
          onClick={() => onSelect(i)}
          className={`h-8 shrink-0 rounded-full px-3.5 text-[13.5px] font-medium ${i === active ? "bg-accent text-white" : "text-ink-2 hover:bg-hover"}`}
        >
          {areaTitle(a, timeline)}
        </button>
      ))}
    </div>
  );
}

function ListEditor({ room, timeline, layout }: { room: RoomSummary; timeline: RoomTimeline; layout: RoomLayout }) {
  const areas = layoutAreas(layout);
  // `id`: the new area's, decided when the picker opens (a website's page names its area).
  const [picker, setPicker] = useState<{ anchor: DOMRect; area: LayoutArea | null; id: string } | null>(null);
  // A choice can take a moment (a new topic, a website's page): it closes only the picker it came from.
  const pick = (c: AreaChoice, from: { area: LayoutArea | null; id: string }) => {
    updateDraft(room.roomId, (l) => (from.area ? updateArea(l, from.area.id, c) : addArea(l, { ...c, id: from.id })));
    setPicker((p) => (p?.id === from.id ? null : p));
  };
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-bg px-3 py-3" aria-label="Areas in this layout">
      {areas.map((a, i) => {
        const title = areaTitle(a, timeline);
        return (
          <div key={a.id} className="mb-2 flex h-12 items-center gap-1 rounded-[12px] border border-line bg-surface pr-1.5 pl-3.5">
            <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{title}</span>
            <IconButton label={`Move ${title} up`} disabled={i === 0} onClick={() => updateDraft(room.roomId, (l) => swapAreas(l, a.id, areas[i - 1]!.id))}>
              <ArrowUp size={16} />
            </IconButton>
            <IconButton label={`Move ${title} down`} disabled={i === areas.length - 1} onClick={() => updateDraft(room.roomId, (l) => swapAreas(l, a.id, areas[i + 1]!.id))}>
              <ArrowDown size={16} />
            </IconButton>
            <IconButton label={`Change what ${title} shows`} onClick={(e) => setPicker({ anchor: e.currentTarget.getBoundingClientRect(), area: a, id: a.id })}>
              <Pencil size={15} />
            </IconButton>
            {a.kind === "website" && <HeaderToggle roomId={room.roomId} area={a} title={title} size={15} />}
            {areas.length > 1 && (
              <IconButton label={`Remove ${title}`} onClick={() => updateDraft(room.roomId, (l) => removeArea(l, a.id))}>
                <Trash2 size={15} />
              </IconButton>
            )}
          </div>
        );
      })}
      <Button className="mt-1 w-full" icon={<Plus size={15} />} onClick={(e) => setPicker({ anchor: e.currentTarget.getBoundingClientRect(), area: null, id: `a${Math.random().toString(36).slice(2, 9)}` })}>
        Add an area
      </Button>
      {picker && (
        <AreaPicker
          room={room}
          timeline={timeline}
          areaId={picker.id}
          current={picker.area ? { kind: picker.area.kind, ...(picker.area.ref ? { ref: picker.area.ref } : {}) } : { kind: "chat", ref: "-" }}
          anchor={picker.anchor}
          onPick={(c) => pick(c, picker)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

export function PhoneLayout({ room, timeline, layout, editing }: { room: RoomSummary; timeline: RoomTimeline; layout: RoomLayout; editing: boolean }) {
  const areas = layoutAreas(layout);
  const [active, setActive] = useState(0);
  const index = Math.min(active, areas.length - 1);
  const current = areas[index];
  const touch = useRef<{ x: number; y: number } | null>(null);
  if (editing) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <EditBar room={room} layout={layout} />
        <ListEditor room={room} timeline={timeline} layout={layout} />
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {areas.length > 1 && <Tabs areas={areas} timeline={timeline} active={index} onSelect={setActive} />}
      <div
        className="flex min-h-0 flex-1"
        // A sideways swipe moves to the next or previous area.
        onTouchStart={(e) => (touch.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY })}
        onTouchEnd={(e) => {
          const start = touch.current;
          const t = e.changedTouches[0];
          touch.current = null;
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(t.clientY - start.y)) setActive(Math.max(0, Math.min(areas.length - 1, index + (dx < 0 ? 1 : -1))));
        }}
      >
        {current && <AreaFrame key={current.id} room={room} timeline={timeline} area={current} editing={false} single />}
      </div>
    </div>
  );
}
