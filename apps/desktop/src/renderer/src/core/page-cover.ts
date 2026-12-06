// Web UI over web UI. Native pages (the website you're on, website areas) are
// drawn above the UI, so whatever the UI draws over them (the undocked sidebar,
// a menu, a dialog, a drag) would be hidden, and the pages would swallow the
// cursor. While the UI is drawn over them they step aside and their snapshots
// take their place: the UI is on top, and it gets the mouse.
import { useEffect } from "react";
import { create } from "zustand";
import type { PageShot } from "../../../shared/ipc";
import { useSidebarPeek } from "@/components/sidebar/FloatingSidebar";
import { useTitlePeek } from "@/components/conversation/TitleBarFrame";
import { SLIDE_MS } from "@/components/common/peek";
import { useOverlayOpen } from "@/hooks/useOverlayOpen";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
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

/** While covered, what's under the UI changed (you opened something from the undocked sidebar): fresh snapshots. */
export async function refreshCover(): Promise<void> {
  const pages = bridge.pages;
  if (!pages || !covered) return;
  const mine = round;
  const shots = await pages.snapshot().catch(() => null);
  if (shots && covered && mine === round) usePageShots.setState({ shots });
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

/** Shell: the undocked sidebar or title bar out, or anything drawn over the pages (a menu, a dialog, a drag): cover them. */
export function usePageCover(): void {
  const peek = useSidebarPeek((s) => s.open);
  const title = useTitlePeek((s) => s.open);
  const overlay = useOverlayOpen();
  const want = peek || title || overlay;
  useEffect(() => {
    if (want) {
      void coverPages();
      return;
    }
    // The sidebar or title bar slides back in over the snapshots first; then the live
    // pages return (drawn above the UI, they would hide the slide).
    const back = setTimeout(uncoverPages, SLIDE_MS);
    return () => clearTimeout(back);
  }, [want]);
  useEffect(() => () => uncoverPages(), []);
  // Something else opened under the cover (a conversation, another website): once it's
  // placed, and again once it has loaded a little, its snapshot replaces the old one.
  const view = useUi((s) => s.view);
  const site = useOldWeb((s) => (s.draft ? null : s.activeId));
  useEffect(() => {
    if (!covered) return;
    const soon = setTimeout(() => void refreshCover(), 180);
    const later = setTimeout(() => void refreshCover(), 900);
    return () => {
      clearTimeout(soon);
      clearTimeout(later);
    };
  }, [view, site]);
}
