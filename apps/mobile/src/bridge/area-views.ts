// Room layouts' website areas on a phone (bridge.areaViews): pages of the
// WebTabs plugin (ids from AREA_BASE up, apart from Old Web's tabs), one per
// area. A phone shows one area at a time; "place" shows or hides one page
// without touching the others. Locked (you follow the editors): the native view
// refuses link clicks, form posts and new windows, and says what it refused.
import type { PluginListenerHandle } from "@capacitor/core";
import type { AreaViewUpdate, OldWebCommand, W4Bridge } from "../../../desktop/src/shared/ipc";
import { AREA_BASE, webTabs } from "./webtabs";
import { closedView, openedView } from "./web-views";

type Update = { id: number; url?: string; title?: string; loading?: boolean; canGoBack?: boolean; canGoForward?: boolean };
interface WebTabsAreas {
  open(o: { id: number; url: string; profile: string; locked?: boolean }): Promise<void>;
  load(o: { id: number; url: string }): Promise<void>;
  close(o: { id: number }): Promise<void>;
  command(o: { id: number; command: OldWebCommand }): Promise<void>;
  setLocked(o: { id: number; locked: boolean }): Promise<void>;
  place(o: { id: number; x: number; y: number; width: number; height: number; visible: boolean }): Promise<void>;
  addListener(event: "update", cb: (u: Update) => void): Promise<PluginListenerHandle>;
  addListener(event: "newWindow", cb: (u: { id: number; url: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "blocked", cb: (u: { id: number; url: string }) => void): Promise<PluginListenerHandle>;
}
const WebTabs = webTabs<WebTabsAreas>();

export function createAreaViews(): NonNullable<W4Bridge["areaViews"]> {
  const ids = new Map<string, number>();
  const keys = new Map<number, string>();
  const pages = new Map<string, AreaViewUpdate>();
  const updates = new Set<(u: AreaViewUpdate) => void>();
  const blocked = new Set<(b: { key: string; url: string }) => void>();
  let next = AREA_BASE;
  const idOf = (key: string) => ids.get(key);
  /** Where each page was last placed ("hidden" or its rectangle). */
  const placed = new Map<number, string>();

  void WebTabs.addListener("update", (u) => {
    const key = keys.get(u.id);
    if (!key) return;
    const prev = pages.get(key) ?? { key, url: "", title: "", loading: false, canGoBack: false, canGoForward: false };
    const page: AreaViewUpdate = { ...prev, ...Object.fromEntries(Object.entries(u).filter(([k, v]) => k !== "id" && v !== undefined && v !== "")) };
    pages.set(key, page);
    for (const cb of updates) cb(page);
  });
  // A leader's link that opens a new window: the area goes there.
  void WebTabs.addListener("newWindow", ({ id, url }) => keys.has(id) && void WebTabs.load({ id, url }));
  void WebTabs.addListener("blocked", ({ id, url }) => {
    const key = keys.get(id);
    if (key) for (const cb of blocked) cb({ key, url });
  });

  return {
    open(key, url, workspace, locked) {
      let id = idOf(key);
      if (id === undefined) {
        id = next++;
        ids.set(key, id);
        keys.set(id, key);
      }
      placed.delete(id);
      openedView(id, workspace);
      void WebTabs.open({ id, url, profile: workspace, locked });
    },
    load: (key, url) => {
      const id = idOf(key);
      if (id !== undefined) void WebTabs.load({ id, url });
    },
    setLocked: (key, locked) => {
      const id = idOf(key);
      if (id !== undefined) void WebTabs.setLocked({ id, locked }).catch(() => undefined);
    },
    setBounds: (key, rect) => {
      const id = idOf(key);
      if (id === undefined) return;
      // The same place again (a keyboard animation, a re-render) isn't sent to the native side.
      const where = rect ? `${rect.x}:${rect.y}:${rect.width}:${rect.height}` : "hidden";
      if (placed.get(id) === where) return;
      placed.set(id, where);
      void WebTabs.place(rect ? { id, ...rect, visible: true } : { id, x: 0, y: 0, width: 0, height: 0, visible: false }).catch(() => undefined);
    },
    command: (key, cmd) => {
      const id = idOf(key);
      if (id !== undefined) void WebTabs.command({ id, command: cmd });
    },
    close: (key) => {
      const id = idOf(key);
      if (id === undefined) return;
      ids.delete(key);
      keys.delete(id);
      pages.delete(key);
      placed.delete(id);
      closedView(id);
      void WebTabs.close({ id });
    },
    onUpdate: (cb) => {
      updates.add(cb);
      return () => updates.delete(cb);
    },
    onBlocked: (cb) => {
      blocked.add(cb);
      return () => blocked.delete(cb);
    },
  };
}
