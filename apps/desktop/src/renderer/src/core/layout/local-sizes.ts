// Sizes you dragged in a room's layout: yours only (the room's starting sizes stay
// as editors set them), kept on this device per split for as long as that split
// has the same parts.
import type { LayoutNode, RoomLayout } from "@w4/events";

export type LocalSizes = Record<string, number[]>;

const key = (roomId: string) => `w4.layoutSizes.${roomId}`;

export function readLocalSizes(roomId: string): LocalSizes {
  try {
    const v = JSON.parse(localStorage.getItem(key(roomId)) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as LocalSizes) : {};
  } catch {
    return {};
  }
}

export function writeLocalSizes(roomId: string, sizes: LocalSizes): void {
  if (Object.keys(sizes).length) localStorage.setItem(key(roomId), JSON.stringify(sizes));
  else localStorage.removeItem(key(roomId));
}

/** Pure: the sizes to draw a split with: yours if they still fit it, else the room's. */
export function sizesFor(split: Extract<LayoutNode, { type: "split" }>, mine: LocalSizes): number[] {
  const s = mine[split.id];
  return s && s.length === split.children.length && s.every((x) => x > 0) ? s : split.sizes;
}

/** Pure: forgets yours for splits that are gone or changed shape. */
export function pruneLocalSizes(mine: LocalSizes, layout: RoomLayout | null): LocalSizes {
  const shapes = new Map<string, number>();
  const walk = (n: LayoutNode) => {
    if (n.type === "split") {
      shapes.set(n.id, n.children.length);
      n.children.forEach(walk);
    }
  };
  if (layout) walk(layout.root);
  return Object.fromEntries(Object.entries(mine).filter(([id, s]) => shapes.get(id) === s.length));
}
