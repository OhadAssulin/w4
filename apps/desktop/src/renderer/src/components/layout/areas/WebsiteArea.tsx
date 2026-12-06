// A website area, "follow along": editors take the page where they want (the
// address bar, links, back and forward) and everyone's view of it follows; the
// others can scroll and read but not navigate it (a link offers a tab of their
// own). Each person loads it with their own logins (their profile's session).
import { findArea, showsHeader, updateArea, type LayoutArea } from "@w4/events";
import { ArrowLeft, ArrowRight, ExternalLink, Globe, RotateCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/common/Button";
import { useReadOnly } from "@/components/conversation/read-only";
import { bridge } from "@/core/config";
import { fetchSite, publishLayout, shareSite } from "@/core/layout/actions";
import { hostOf, toWebUrl } from "@/core/layout/layout-model";
import { useAreaView } from "@/core/layout/use-area-view";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useOverlayOpen } from "@/hooks/useOverlayOpen";
import { canCoverPages } from "@/core/page-cover";
import { useLayoutEdit } from "@/stores/layout-edit";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

type Site = { url: string; title?: string; sender?: string; senderName?: string };

/** The page the area shows: from the loaded conversation, else fetched (older history). */
function useSite(room: RoomSummary, timeline: RoomTimeline, ref: string | undefined): Site | null {
  const inTimeline = ref ? timeline.sites[ref] : undefined;
  const [fetched, setFetched] = useState<Site | null>(null);
  useEffect(() => {
    if (!ref || inTimeline) return;
    let live = true;
    void fetchSite(room.roomId, ref).then((s) => {
      // Only from someone who may change the layout (the same rule as for the loaded ones).
      if (live && s && room.layoutEditors.includes(s.sender)) setFetched({ url: s.url, ...(s.title ? { title: s.title } : {}), sender: s.sender, senderName: room.members.find((m) => m.userId === s.sender)?.name });
    });
    return () => {
      live = false;
    };
  }, [room.roomId, room.layoutEditors, room.members, ref, inTimeline]);
  return inTimeline ?? fetched;
}

function openOwnTab(url: string, workspace: string): void {
  bridge.oldWeb.open(url, workspace);
  useUi.getState().go({ type: "oldweb" });
}

export function WebsiteArea({ room, timeline, area, title }: { room: RoomSummary; timeline: RoomTimeline; area: LayoutArea; title: string }) {
  const key = `${room.roomId}/${area.id}`;
  const site = useSite(room, timeline, area.ref);
  const readOnly = useReadOnly();
  const leads = room.canEditLayout && !readOnly;
  const overlay = useOverlayOpen();
  const dragging = useLayoutEdit((s) => s.dragging);
  const box = useRef<HTMLDivElement>(null);
  // Your own choice (this device), like websites': hide the address bar (an editor may hide the whole header for everyone).
  const addressBar = useUi((s) => s.addressBar);
  const page = useAreaView({ key, url: site?.url ?? null, workspace: room.workspace, locked: !leads, show: (canCoverPages() || !overlay) && !dragging, el: box });
  useLead({ room, area, site, page, leads });
  const [blocked, setBlocked] = useState<string | null>(null);
  useEffect(() => bridge.areaViews?.onBlocked((b) => b.key === key && setBlocked(b.url)), [key]);

  if (!bridge.areaViews) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-surface text-[13px] text-muted">
        <Globe size={22} className="text-accent-icon" />
        {site ? hostOf(site.url) : "No page yet"}
        {site && <Button size="sm" onClick={() => openOwnTab(site.url, room.workspace)}>Open the website</Button>}
      </div>
    );
  }
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      {/* Its header (unless an editor hid it): the address bar for editors, whom you follow for the rest. */}
      {showsHeader(area) && addressBar && (leads ? <LeadBar areaKey={key} title={title} url={page?.url || site?.url || ""} page={page} /> : <FollowBar site={site} url={page?.url || site?.url || ""} />)}
      <div ref={box} className="min-h-0 flex-1" aria-label={`${title} page`}>
        {!site && <p className="pt-10 text-center text-[13px] text-muted">{area.ref ? "Loading the page…" : "No page yet."}</p>}
      </div>
      {blocked && (
        <div role="status" className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-2 rounded-[12px] border border-line bg-surface py-2 pr-1.5 pl-3 text-[13px] shadow-[0_10px_30px_-12px_rgba(23,19,31,0.4)]">
          <span className="min-w-0 flex-1 truncate">This page follows {site?.senderName ?? "the editors"}. Open {hostOf(blocked)} in a tab of your own?</span>
          <Button size="sm" icon={<ExternalLink size={14} />} onClick={() => (openOwnTab(blocked, room.workspace), setBlocked(null))}>
            Open
          </Button>
          <IconButton label="Not now" onClick={() => setBlocked(null)}>
            <X size={15} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

/**
 * You lead (you may change the layout): where you take the page, everyone follows.
 * A move is shared once it settles; the first seconds after the page followed
 * someone else don't count (redirects there aren't yours to share).
 */
function useLead({ room, area, site, page, leads }: { room: RoomSummary; area: LayoutArea; site: Site | null; page: { url: string; title: string; loading: boolean } | null; leads: boolean }) {
  const quietUntil = useRef(0);
  const me = useSession((s) => s.userId);
  // Someone joined: what they missed is encrypted to keys they don't have, so the
  // one who last shared the page shares it again (they can read that one).
  const joined = room.members.filter((m) => m.membership === "join").length;
  const seen = useRef(joined);
  useEffect(() => {
    const grew = joined > seen.current;
    seen.current = joined;
    if (!grew || !leads || !site || site.sender !== me) return;
    const t = setTimeout(() => void share(room.roomId, area.id, site.url, site.title).catch(() => undefined), 2500);
    return () => clearTimeout(t);
  }, [joined, leads, site, me, room.roomId, area.id]);
  useEffect(() => {
    quietUntil.current = Date.now() + 3000;
  }, [site?.url]);
  useEffect(() => {
    if (!leads || !page || !site || page.loading || !/^https?:\/\//i.test(page.url) || page.url === site.url) return;
    if (Date.now() < quietUntil.current) return;
    const t = setTimeout(() => {
      void share(room.roomId, area.id, page.url, page.title || undefined).catch(() => useUi.getState().toast("Couldn't share the page with the room.", "error"));
    }, 700);
    return () => clearTimeout(t);
  }, [leads, page, site, room.roomId, area.id]);
}

/** Shares a page (encrypted) and points the area at it: everyone loads it. */
async function share(roomId: string, areaId: string, url: string, title?: string): Promise<void> {
  const ref = await shareSite(roomId, areaId, url, title);
  const latest = useRooms.getState().rooms[roomId]?.layout;
  if (latest && findArea(latest, areaId)) await publishLayout(roomId, updateArea(latest, areaId, { kind: "website", ref }));
}

function LeadBar({ areaKey, title, url, page }: { areaKey: string; title: string; url: string; page: { canGoBack: boolean; canGoForward: boolean; loading: boolean } | null }) {
  const [value, setValue] = useState(url);
  useEffect(() => setValue(url), [url]);
  const views = bridge.areaViews;
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line-soft bg-header px-2">
      <IconButton label="Back" disabled={!page?.canGoBack} onClick={() => views?.command(areaKey, "back")}>
        <ArrowLeft size={15} />
      </IconButton>
      <IconButton label="Forward" disabled={!page?.canGoForward} onClick={() => views?.command(areaKey, "forward")}>
        <ArrowRight size={15} />
      </IconButton>
      <IconButton label="Reload" onClick={() => views?.command(areaKey, "reload")}>
        <RotateCw size={14} />
      </IconButton>
      <form
        className="min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) views?.load(areaKey, toWebUrl(value));
        }}
      >
        <input
          aria-label={`Address for ${title}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-7 w-full rounded-[6px] border border-lavender-line bg-lavender-card px-2.5 text-[12.5px] text-ink outline-none focus:border-lavender-card-line focus:bg-surface"
        />
      </form>
      <span className="shrink-0 px-1.5 text-[11.5px] text-muted">Everyone here follows you</span>
    </div>
  );
}

function FollowBar({ site, url }: { site: Site | null; url: string }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-soft bg-header px-3 text-[12.5px] text-muted" aria-label="Following">
      <Globe size={14} className="shrink-0 text-accent-icon" />
      <span className="shrink-0 font-medium text-ink-2">Following {site?.senderName ?? "the editors"}</span>
      <span className="min-w-0 truncate">{url.replace(/^https?:\/\//, "")}</span>
    </div>
  );
}
