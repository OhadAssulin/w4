// What a room's layout shows, in words (pure: no client, no stores).
import { LayoutSite, layoutAreas, mayEditLayout, type LayoutArea, type PowerLevelsContent, type RoomLayout } from "@w4/events";
import type { AppItem, RoomTimeline } from "../types";
import { searchUrl } from "../../../../shared/search";

export const hostOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Topics in the loaded conversation (messages that start one), newest last. */
export function topicsOf(timeline: RoomTimeline): { id: string; title: string }[] {
  return timeline.items.flatMap((i) => (i.kind === "message" && i.topic ? [{ id: i.id, title: i.topic }] : []));
}

export const appsOf = (timeline: RoomTimeline) => timeline.items.filter((i): i is AppItem => i.kind === "app");

/** An area's name: the conversation, a topic's title, an app's title, a website's page. */
export function areaTitle(area: LayoutArea, timeline: RoomTimeline): string {
  if (area.kind === "chat") return area.ref ? (topicsOf(timeline).find((t) => t.id === area.ref)?.title ?? "Topic") : "Conversation";
  if (area.kind === "app") return appsOf(timeline).find((a) => a.id === area.ref)?.card.title ?? "App";
  const site = area.ref ? timeline.sites[area.ref] : undefined;
  return site?.title || (site ? hostOf(site.url) : "Website");
}

export const inLayout = (layout: RoomLayout | null, kind: LayoutArea["kind"], ref: string) => layoutAreas(layout).some((a) => a.kind === kind && a.ref === ref);

/** What's typed in a website area's address bar, as a page to load. */
export function toWebUrl(input: string): string {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return text;
  if (/^localhost(:\d+)?(\/|$)/i.test(text) || /^127\.0\.0\.1(:\d+)?(\/|$)/.test(text)) return `http://${text}`;
  if (/^[^\s]+\.[^\s]{2,}$/.test(text)) return `https://${text}`;
  return searchUrl(text);
}

/**
 * A website area's page (w4.layout.site, encrypted, so the server can't check who
 * sent it): only from someone who may change the layout, else ignored.
 */
export function acceptedSite(content: unknown, sender: string, pl: PowerLevelsContent | null | undefined, creators: readonly string[]): LayoutSite | null {
  const site = LayoutSite.safeParse(content);
  return site.success && mayEditLayout(pl, sender, creators) ? site.data : null;
}
