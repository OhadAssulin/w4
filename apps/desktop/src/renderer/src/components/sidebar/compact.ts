// A narrow sidebar (dragged down to its icons): conversations show as their
// pictures, websites as their icons, folders as a folder; names in tooltips.
import { createContext, useContext } from "react";

/** Narrower than this, the sidebar shows icons only. */
export const COMPACT_BELOW = 180;
/** Dragged narrower than this, it snaps to its icons' width. */
export const COMPACT_SNAP = 150;
export const COMPACT_WIDTH = 76;

export const SidebarCompact = createContext(false);
export const useCompact = () => useContext(SidebarCompact);
