// Sizes you dragged in rooms' layouts (yours only), per room: read from this
// device when first needed, saved as you drag, cleared by "Reset sizes".
import { create } from "zustand";
import { readLocalSizes, writeLocalSizes, type LocalSizes } from "@/core/layout/local-sizes";

export const useLayoutSizes = create<{ byRoom: Record<string, LocalSizes> }>(() => ({ byRoom: {} }));

export function localSizesOf(roomId: string): LocalSizes {
  const known = useLayoutSizes.getState().byRoom[roomId];
  if (known) return known;
  const read = readLocalSizes(roomId);
  useLayoutSizes.setState((s) => ({ byRoom: { ...s.byRoom, [roomId]: read } }));
  return read;
}

export function setLocalSizes(roomId: string, sizes: LocalSizes): void {
  writeLocalSizes(roomId, sizes);
  useLayoutSizes.setState((s) => ({ byRoom: { ...s.byRoom, [roomId]: sizes } }));
}

export const resetLocalSizes = (roomId: string) => setLocalSizes(roomId, {});
