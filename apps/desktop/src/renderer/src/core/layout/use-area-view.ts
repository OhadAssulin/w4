// A website area's native page (bridge.areaViews): opened with the area, at the
// page everyone follows, drawn where the area is, locked for people who follow
// rather than lead. It lives as long as the area: leaving the conversation only
// hides it (coming back finds it as you left it, not reloaded); it closes when the
// area leaves the layout, or the conversation is gone (closeStaleAreaViews).
import { layoutAreas } from "@w4/events";
import { useEffect, useState, type RefObject } from "react";
import type { AreaViewUpdate } from "../../../../shared/ipc";
import { useSidebarPeek } from "@/components/sidebar/FloatingSidebar";
import { useRooms } from "@/stores/rooms";
import type { RoomSummary } from "../types";
import { bridge } from "../config";
import { canCoverPages } from "../page-cover";

/** Pages open now, by area key ("<room id>/<area id>"): the page loaded, its latest state, when last shown. */
const opened = new Map<string, { url: string; page: AreaViewUpdate | null; shownAt: number }>();
/** Hidden pages kept beyond this many: the least recently shown close. */
const KEEP_HIDDEN = 8;

/** Area keys showing right now (mounted). */
const showingAreas = new Set<string>();

/** Closes the pages of areas that are gone (removed from their layout, or their conversation left), and old hidden ones. */
function closeStaleAreaViews(rooms: Record<string, RoomSummary>): void {
  const views = bridge.areaViews;
  if (!views) return;
  for (const key of opened.keys()) {
    const at = key.lastIndexOf("/");
    const room = rooms[key.slice(0, at)];
    const areaId = key.slice(at + 1);
    const still = room?.membership === "join" && layoutAreas(room.layout).some((a) => a.id === areaId && a.kind === "website");
    if (!still) {
      views.close(key);
      opened.delete(key);
    }
  }
  const hidden = [...opened.entries()].filter(([k]) => !showingAreas.has(k)).sort((a, b) => b[1].shownAt - a[1].shownAt);
  for (const [key] of hidden.slice(KEEP_HIDDEN)) {
    views.close(key);
    opened.delete(key);
  }
}

export function useAreaView(opts: { key: string; url: string | null; workspace: string; locked: boolean; show: boolean; el: RefObject<HTMLElement | null> }): AreaViewUpdate | null {
  const { key, url, workspace, locked, show, el } = opts;
  const views = bridge.areaViews;
  // Back to an area left open: its page's last state, until the next update.
  const [page, setPage] = useState<AreaViewUpdate | null>(() => opened.get(key)?.page ?? null);

  useEffect(
    () =>
      views?.onUpdate((u) => {
        if (u.key !== key) return;
        const known = opened.get(key);
        if (known) known.page = u;
        setPage(u);
      }),
    [views, key],
  );
  // Open once there's a page (or find it still open); follow it when it changes, never reloading it.
  useEffect(() => {
    if (!views || !url) return;
    const known = opened.get(key);
    if (!known) {
      views.open(key, url, workspace, locked);
      opened.set(key, { url, page: null, shownAt: Date.now() });
    } else if (url !== known.url) {
      views.load(key, url);
      known.url = url;
    }
  }, [views, key, workspace, url, locked]);
  useEffect(() => views?.setLocked(key, locked), [views, key, locked]);
  // Showing now (the janitor keeps it); leaving only hides it (below).
  useEffect(() => {
    showingAreas.add(key);
    return () => {
      showingAreas.delete(key);
      const known = opened.get(key);
      if (known) known.shownAt = Date.now();
    };
  }, [key]);

  // Where it's drawn (CSS px), or hidden.
  useEffect(() => {
    const node = el.current;
    if (!views) return;
    if (!show || !node || !url) {
      views.setBounds(key, null);
      return;
    }
    let frame = 0;
    const send = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = node.getBoundingClientRect();
        // The undocked sidebar is out: the page slides over by as much, like Old Web.
        // (Where pages step aside for their snapshots instead, nothing moves.)
        const shift = canCoverPages() ? 0 : Math.max(0, useSidebarPeek.getState().right - r.left);
        views.setBounds(key, r.width > shift && r.height > 0 ? { x: r.left + shift, y: r.top, width: r.width - shift, height: r.height } : null);
      });
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(node);
    window.addEventListener("resize", send);
    const unsubPeek = useSidebarPeek.subscribe(send);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("resize", send);
      unsubPeek();
      views.setBounds(key, null);
    };
  }, [views, key, show, url, el]);
  return page;
}

/**
 * Shell: when conversations change (a layout edited, a room left), close the pages of
 * areas that are gone. Straight from the store, so it never re-renders the Shell.
 */
export function useAreaViewJanitor(): void {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const run = ({ rooms, loaded }: { rooms: Record<string, RoomSummary>; loaded: boolean }) => {
      if (!loaded) return;
      clearTimeout(t);
      t = setTimeout(() => closeStaleAreaViews(rooms), 500);
    };
    run(useRooms.getState());
    const unsubscribe = useRooms.subscribe((s, p) => {
      if (s.rooms !== p.rooms || s.loaded !== p.loaded) run(s);
    });
    return () => {
      unsubscribe();
      clearTimeout(t);
    };
  }, []);
}
