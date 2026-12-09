// A card in the phone's tab switcher: what a tab looks like, small. A conversation
// shows its latest messages (and its app, above them, if it's open there), a website
// its page's name and address, an app tab its app. Drawn from what W4 already has
// (no screenshots), so every card is up to date.
import { Earth } from "lucide-react";
import { NamedIcon } from "@/components/common/Icon";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { SiteIcon, SiteTile } from "@/components/sidebar/WebRow";
import { useAppName, useSiteName, useTabName } from "@/components/sidebar/tab-names";
import { usePhoneShare } from "@/components/conversation/PhoneSplit";
import { plainText } from "@/core/format";
import { hostOf } from "@/core/layout/layout-names";
import type { OpenTab } from "@/core/open-tabs";
import { isGroupKind } from "@/core/room-model";
import type { AppItem, RoomSummary, TimelineItem } from "@/core/types";
import { useRoomBackground } from "@/hooks/useRoomBackground";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";

/** How many of a conversation's latest messages its card shows. */
const SHOWN = 7;

/** A tab's name, as the list shows it (yours for it, if you gave it one). */
export function useOpenTabName(t: OpenTab): string {
  const own = t.kind === "room" ? t.room.name : t.kind === "app" ? t.app.title : "";
  const room = useTabName(t.kind === "room" ? t.room.roomId : "", own);
  const app = useAppName(t.kind === "app" ? t.app : { eventId: "", title: "" });
  const site = useSiteName(t.kind === "site" ? t.tab : { id: -1, pinned: false, url: "", pinnedUrl: null, title: "" });
  return t.kind === "room" ? room : t.kind === "app" ? app : site || hostOf(t.tab.url);
}

/** The tab's face, beside its name above the card. */
export function OpenTabIcon({ t, size = 18 }: { t: OpenTab; size?: number }) {
  if (t.kind === "room") return <RoomAvatar room={t.room} size={size + 2} />;
  if (t.kind === "site") return t.tab.favicon ? <SiteIcon tab={t.tab} size={size} /> : <Earth size={size} strokeWidth={1.6} className="shrink-0" />;
  return <NamedIcon name={t.app.icon ?? "app-window"} size={size} className="shrink-0" />;
}

function bodyOf(item: TimelineItem): string | null {
  if (item.kind !== "message" || item.redacted || item.threadRoot) return null;
  const text = plainText(item.body).trim();
  if (text) return text;
  if (!item.attachment) return null;
  return item.attachment.kind === "image" ? "Photo" : item.attachment.kind === "video" ? "Video" : item.attachment.kind === "voice" ? "Voice message" : item.attachment.name;
}

function MiniApp({ app }: { app: AppItem }) {
  return (
    <div className="mx-auto my-0.5 flex w-[88%] items-center gap-2 rounded-[10px] border border-line bg-surface px-2.5 py-2">
      <NamedIcon name={app.card.icon} size={14} className="shrink-0 text-accent-icon" />
      <span className="min-w-0 truncate text-[11.5px] font-medium text-ink">{app.card.title}</span>
    </div>
  );
}

function MiniBubble({ mine, sender, text }: { mine: boolean; sender: string | null; text: string }) {
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[84%] rounded-[12px] px-2.5 py-1.5 text-[11.5px] leading-[15px] ${mine ? "bg-bubble-out text-bubble-out-ink" : "border border-bubble-in-line bg-bubble-in text-ink"}`}>
        {sender && <span className="block truncate text-[10.5px] font-semibold text-accent">{sender}</span>}
        <span className="line-clamp-4 break-words whitespace-pre-line">{text}</span>
      </div>
    </div>
  );
}

function MiniHeader({ children }: { children: React.ReactNode }) {
  return <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-soft bg-header px-3">{children}</div>;
}

function RoomPreview({ room, name }: { room: RoomSummary; name: string }) {
  const items = useTimeline((s) => s.byRoom[room.roomId]?.items);
  const openId = useUi((s) => s.openApp[room.roomId] ?? null);
  const layout = useUi((s) => s.layoutByRoom[room.roomId] ?? "chat");
  const background = useRoomBackground(room.roomId);
  const share = usePhoneShare();
  const group = isGroupKind(room.kind);
  const app = openId ? (items?.find((i): i is AppItem => i.kind === "app" && i.id === openId) ?? null) : null;
  // What the conversation looks like now: the app over the chat, or full screen.
  const appShows = app && layout !== "chat";
  const latest = (items ?? []).filter((i) => i.kind === "app" || bodyOf(i)).slice(-SHOWN);
  return (
    <div className="flex h-full flex-col bg-bg">
      <MiniHeader>
        <RoomAvatar room={room} size={24} />
        <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{name}</span>
      </MiniHeader>
      {appShows && (
        <div
          className={`flex ${layout === "app" ? "flex-1" : ""} shrink-0 flex-col items-center justify-center gap-2 border-b border-line-soft bg-panel px-4 text-center`}
          style={layout === "app" ? undefined : { height: `${Math.round(share * 100)}%` }}
        >
          <NamedIcon name={app.card.icon} size={30} strokeWidth={1.5} className="text-accent-icon" />
          <span className="line-clamp-2 text-[13px] font-semibold text-ink">{app.card.title}</span>
        </div>
      )}
      {layout !== "app" || !appShows ? (
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden px-2.5 pt-2 pb-3" style={background}>
          {items ? (
            latest.length ? (
              latest.map((i) => (i.kind === "app" ? <MiniApp key={i.key} app={i} /> : <MiniBubble key={i.key} mine={i.isMine} sender={group && !i.isMine ? i.senderName : null} text={bodyOf(i) ?? ""} />))
            ) : (
              <p className="pb-6 text-center text-[12px] text-muted">No messages yet</p>
            )
          ) : room.previewPlain ? (
            // Not opened since W4 started: its latest message, as the list shows it.
            <MiniBubble mine={false} sender={null} text={room.previewPlain} />
          ) : (
            <p className="pb-6 text-center text-[12px] text-muted">No messages yet</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SitePreview({ t, name }: { t: Extract<OpenTab, { kind: "site" }>; name: string }) {
  const host = hostOf(t.tab.url);
  return (
    <div className="flex h-full flex-col bg-surface">
      <MiniHeader>
        <span className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-bg px-2.5 text-[12px] text-muted">
          <SiteIcon tab={t.tab} size={13} />
          <span className="truncate">{host}</span>
        </span>
      </MiniHeader>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <SiteTile tab={t.tab} size={64} />
        <span className="line-clamp-3 text-[15px] leading-[20px] font-semibold text-ink">{name}</span>
        <span className="truncate text-[12px] text-muted">{host}</span>
      </div>
    </div>
  );
}

function AppTabPreview({ t, name }: { t: Extract<OpenTab, { kind: "app" }>; name: string }) {
  const room = useRooms((s) => s.rooms[t.app.roomId]);
  return (
    <div className="flex h-full flex-col bg-panel">
      <MiniHeader>
        <NamedIcon name={t.app.icon ?? "app-window"} size={16} className="shrink-0 text-accent-icon" />
        <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{name}</span>
      </MiniHeader>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <NamedIcon name={t.app.icon ?? "app-window"} size={44} strokeWidth={1.4} className="text-accent-icon" />
        <span className="line-clamp-2 text-[15px] font-semibold text-ink">{name}</span>
        {room && <span className="truncate text-[12px] text-muted">In {room.name}</span>}
      </div>
    </div>
  );
}

/** `full`: the card's whole preview; else just its top (far from the middle, out of sight). */
export function TabPreview({ t, name, full }: { t: OpenTab; name: string; full: boolean }) {
  if (!full) return <div className="h-full bg-bg" />;
  if (t.kind === "room") return <RoomPreview room={t.room} name={name} />;
  if (t.kind === "site") return <SitePreview t={t} name={name} />;
  return <AppTabPreview t={t} name={name} />;
}
