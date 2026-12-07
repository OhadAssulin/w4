// The sidebar's rows show every face and icon on the same tile: one size, one
// rounded-square shape and one neutral colour, whatever it is (a person's
// photo or initials, an agent's emoji or picture, a group's icon, a website's
// favicon). Avatars elsewhere keep their own looks; inside <UniformTiles> they
// take the tile's.
import { createContext, useContext } from "react";

export const UniformTiles = createContext(false);

/** Inside a sidebar row: draw on the uniform tile. */
export const useUniformTiles = (): boolean => useContext(UniformTiles);

/** The tile's corners: the same rounding as a website's tile (28% of its size). */
export const tileRadius = (size: number): number => Math.round(size * 0.28);

/** The tile's colours: a neutral wash of the theme's ink on its surface (light and dark alike). */
export const UNIFORM_TILE = {
  background: "color-mix(in srgb, var(--w4-ink) 7%, var(--w4-surface))",
  color: "var(--w4-ink-2)",
} as const;
