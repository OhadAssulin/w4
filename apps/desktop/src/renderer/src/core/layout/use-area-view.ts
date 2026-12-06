// A website area's native page (bridge.areaViews): opened with the area, at the
// page everyone follows, drawn where the area is, locked for people who follow
// rather than lead, and gone with the area.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AreaViewUpdate } from "../../../../shared/ipc";
import { useSidebarPeek } from "@/components/sidebar/FloatingSidebar";
import { bridge } from "../config";
import { canCoverPages } from "../page-cover";

export function useAreaView(opts: { key: string; url: string | null; workspace: string; locked: boolean; show: boolean; el: RefObject<HTMLElement | null> }): AreaViewUpdate | null {
  const { key, url, workspace, locked, show, el } = opts;
  const views = bridge.areaViews;
  const [page, setPage] = useState<AreaViewUpdate | null>(null);

  useEffect(() => views?.onUpdate((u) => u.key === key && setPage(u)), [views, key]);
  // Open once there's a page; follow it when it changes (no reopen); close with the area.
  const loaded = useRef<string | null>(null);
  const hasUrl = Boolean(url);
  useEffect(() => {
    if (!views || !url) return;
    if (loaded.current === null) {
      views.open(key, url, workspace, locked);
      loaded.current = url;
    } else if (url !== loaded.current) {
      views.load(key, url);
      loaded.current = url;
    }
  }, [views, key, workspace, url, hasUrl, locked]);
  useEffect(() => views?.setLocked(key, locked), [views, key, locked]);
  useEffect(
    () => () => {
      views?.close(key);
      loaded.current = null;
    },
    [views, key],
  );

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
