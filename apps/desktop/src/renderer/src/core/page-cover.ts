// Web UI over web UI. Native pages (the website you're on, website areas) are
// drawn above the UI, so whatever the UI draws over them (the undocked sidebar,
// a menu, a dialog, a drag) would be hidden, and the pages would swallow the
// cursor. While the UI is drawn over them they step aside and their snapshots
// take their place: the UI is on top, and it gets the mouse.
import { useEffect } from "react";
import { create } from "zustand";
import type { PageShot } from "../../../shared/ipc";
import { useSidebarPeek } from "@/components/sidebar/FloatingSidebar";
import { useOverlayOpen } from "@/hooks/useOverlayOpen";
import { bridge } from "./config";

export const usePageShots = create<{ shots: PageShot[] }>(() => ({ shots: [] }));

/** Pages can step aside for snapshots here (native views; not where the UI hides or moves them itself). */
export const canCoverPages = (): boolean => Boolean(bridge.pages);

let covered = false;
let round = 0;

export async function coverPages(): Promise<void> {
  const pages = bridge.pages;
  if (!pages || covered) return;
  covered = true;
  const mine = ++round;
  const shots = await pages.snapshot().catch(() => [] as PageShot[]);
  // Uncovered while the snapshots were taken: nothing to do.
  if (!covered || mine !== round) return;
  usePageShots.setState({ shots });
  pages.setCovered(true);
}

export function uncoverPages(): void {
  const pages = bridge.pages;
  if (!pages || !covered) return;
  covered = false;
  const mine = ++round;
  pages.setCovered(false);
  // The live pages are back: their snapshots go once they're drawn.
  setTimeout(() => mine === round && usePageShots.setState({ shots: [] }), 120);
}

/** Shell: the undocked sidebar out, or anything drawn over the pages (a menu, a dialog, a drag): cover them. */
export function usePageCover(): void {
  const peek = useSidebarPeek((s) => s.open);
  const overlay = useOverlayOpen();
  const want = peek || overlay;
  useEffect(() => {
    if (want) void coverPages();
    else uncoverPages();
  }, [want]);
  useEffect(() => () => uncoverPages(), []);
}
