// A room split into areas (docs/plan/room-layouts.md). Desktop: the tree of splits,
// with dividers you drag: for yourself (kept on this device), or, while editing,
// the room's starting sizes. Phones show one area at a time (PhoneLayout).
import { layoutAreas, setSplitSizes, type LayoutNode, type LayoutSplit, type RoomLayout } from "@w4/events";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sameJson } from "@/core/continuity/sync-model";
import { pruneLocalSizes, sizesFor, type LocalSizes } from "@/core/layout/local-sizes";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { updateDraft, useLayoutEdit } from "@/stores/layout-edit";
import { localSizesOf, setLocalSizes, useLayoutSizes } from "@/stores/layout-sizes";
import { AreaFrame } from "./AreaFrame";
import { EditBar } from "./EditBar";
import { PhoneLayout } from "./PhoneLayout";

const normalize = (sizes: number[]) => {
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  return sizes.map((x) => x / total);
};

interface Ctx {
  room: RoomSummary;
  timeline: RoomTimeline;
  editing: boolean;
  single: boolean;
  mine: LocalSizes;
  resize: (split: LayoutSplit, sizes: number[]) => void;
  picking: string | null;
  setPicking: (id: string | null) => void;
}

/** Your sizes for this room, pruned to the splits it still has. */
function useLocalSizes(roomId: string, layout: RoomLayout) {
  const stored = useLayoutSizes((s) => s.byRoom[roomId]);
  useEffect(() => {
    const pruned = pruneLocalSizes(localSizesOf(roomId), layout);
    if (!sameJson(pruned, localSizesOf(roomId))) setLocalSizes(roomId, pruned);
  }, [roomId, layout]);
  const save = useCallback((splitId: string, sizes: number[]) => setLocalSizes(roomId, { ...localSizesOf(roomId), [splitId]: sizes }), [roomId]);
  return { mine: stored ?? {}, save };
}

/** Between parts i-1 and i of a split: dragging trades room between them, measured from where the drag started. */
function Divider({ dir, sizes, index, onResize }: { dir: LayoutSplit["dir"]; sizes: number[]; index: number; onResize: (sizes: number[]) => void }) {
  const [drag, setDrag] = useState<{ start: number; total: number; base: number[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drag) return;
    useLayoutEdit.setState({ dragging: true });
    const move = (e: MouseEvent) => {
      const share = ((dir === "row" ? e.clientX : e.clientY) - drag.start) / Math.max(1, drag.total);
      const next = [...drag.base];
      const sum = (drag.base[index - 1] ?? 0) + (drag.base[index] ?? 0);
      const a = Math.min(sum - 0.1, Math.max(0.1, (drag.base[index - 1] ?? 0) + share));
      next[index - 1] = a;
      next[index] = sum - a;
      onResize(next);
    };
    const up = () => setDrag(null);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      useLayoutEdit.setState({ dragging: false });
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [drag, dir, index, onResize]);
  const row = dir === "row";
  return (
    <>
      <div
        ref={ref}
        role="separator"
        aria-orientation={row ? "vertical" : "horizontal"}
        aria-label="Resize areas"
        onMouseDown={(e) => {
          e.preventDefault();
          const parent = ref.current?.parentElement?.getBoundingClientRect();
          setDrag({ start: row ? e.clientX : e.clientY, total: (row ? parent?.width : parent?.height) ?? 1, base: normalize(sizes) });
        }}
        className={`group relative z-10 shrink-0 bg-line ${row ? "w-px cursor-col-resize" : "h-px cursor-row-resize"}`}
      >
        <span className={`absolute ${row ? "inset-y-0 -left-[3px] w-[7px]" : "inset-x-0 -top-[3px] h-[7px]"} group-hover:bg-accent/20`} />
      </div>
      {drag && createPortal(<div className={`fixed inset-0 z-[80] ${row ? "cursor-col-resize" : "cursor-row-resize"}`} />, document.body)}
    </>
  );
}

function NodeView({ node, ctx }: { node: LayoutNode; ctx: Ctx }) {
  if (node.type === "area") {
    return (
      <AreaFrame
        room={ctx.room}
        timeline={ctx.timeline}
        area={node}
        editing={ctx.editing}
        single={ctx.single}
        pickNow={ctx.picking === node.id}
        onPicked={(next) => ctx.setPicking(next ?? null)}
      />
    );
  }
  const sizes = ctx.editing ? node.sizes : sizesFor(node, ctx.mine);
  return (
    <div className={`flex min-h-0 min-w-0 flex-1 ${node.dir === "row" ? "flex-row" : "flex-col"}`}>
      {node.children.map((child, i) => (
        <Fragment key={child.id}>
          {i > 0 && <Divider dir={node.dir} sizes={sizes} index={i} onResize={(next) => ctx.resize(node, next)} />}
          <div className="flex min-h-0 min-w-0 overflow-hidden" style={{ flexGrow: sizes[i] ?? 1, flexShrink: 1, flexBasis: 0 }}>
            <NodeView node={child} ctx={ctx} />
          </div>
        </Fragment>
      ))}
    </div>
  );
}

export function RoomLayoutView({ room, timeline, layout, editing }: { room: RoomSummary; timeline: RoomTimeline; layout: RoomLayout; editing: boolean }) {
  const phone = usePhone();
  const { mine, save } = useLocalSizes(room.roomId, layout);
  const [picking, setPicking] = useState<string | null>(null);
  const resize = useCallback(
    (split: LayoutSplit, sizes: number[]) => {
      if (editing) updateDraft(room.roomId, (l) => setSplitSizes(l, split.id, sizes));
      else save(split.id, sizes);
    },
    [editing, room.roomId, save],
  );
  if (phone) return <PhoneLayout room={room} timeline={timeline} layout={layout} editing={editing} />;
  const ctx: Ctx = { room, timeline, editing, single: layoutAreas(layout).length === 1, mine, resize, picking, setPicking };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {editing && <EditBar room={room} layout={layout} />}
      <div className="flex min-h-0 min-w-0 flex-1">
        <NodeView node={layout.root} ctx={ctx} />
      </div>
    </div>
  );
}
