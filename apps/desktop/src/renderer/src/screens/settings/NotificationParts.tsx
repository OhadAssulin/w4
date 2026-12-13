// Pieces of Settings → Notifications: a live preview of what a notification
// will show, the pause controls, and the muted conversations.
import { isPhone } from "@/hooks/usePhone";
import { BellOff, Moon } from "lucide-react";
import { Button } from "@/components/common/Button";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { sidebarActions } from "@/core/matrix/sidebar";
import { isPaused, notificationText, pauseLabel, tomorrowMorning } from "@/core/notify-policy";
import { usePreferences, type NotifyPrefs } from "@/core/preferences";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";
import { Card, StatusPill } from "./parts";
import { brandInitials } from "@w4/events";
import { useBrand } from "@/core/brand";

const SAMPLE = {
  kind: "group" as const,
  roomName: "Lisbon trip",
  preview: { senderId: "@maya:w4", senderName: "Maya", ts: 0, kind: "text" as const, body: "Found a flat near Alfama. 3 nights?", isMine: false },
  mentionsMe: false,
  muted: false,
  viewing: false,
  focused: false,
  ageMs: 0,
  now: 0,
};

/** A small picture of a notification, as the chosen preview style would show it. */
export function NotificationPreview({ prefs }: { prefs: NotifyPrefs }) {
  const { name: brand, icon } = useBrand();
  const text = notificationText(prefs, SAMPLE, brand);
  return (
    <div className="flex w-[300px] max-w-full items-start gap-3 rounded-[14px] border border-line-soft bg-panel/80 px-3.5 py-3 shadow-[0_8px_24px_-14px_rgba(0,0,0,0.3)]" aria-label="Notification preview">
      {icon ? (
        <img src={icon} alt="" aria-hidden="true" className="mt-0.5 h-8 w-8 shrink-0 rounded-[8px]" />
      ) : (
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-accent text-[11px] font-bold text-white" aria-hidden="true">
          {brandInitials(brand)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[13px] font-semibold text-ink">{text.title}</span>
          <span className="shrink-0 text-[11px] text-faint">now</span>
        </span>
        {text.subtitle && <span className="block truncate text-[12px] font-medium text-ink-2">{text.subtitle}</span>}
        <span className="block truncate text-[12px] text-muted">{text.body}</span>
      </span>
    </div>
  );
}

export function PauseControls() {
  const { notify, setNotify } = usePreferences();
  const now = Date.now();
  const paused = isPaused(notify, now) && notify.pausedUntil !== null;
  if (paused) {
    return (
      <div className="flex items-center gap-2">
        <StatusPill tone="warn">
          <Moon size={11} className="mr-1" /> {pauseLabel(notify.pausedUntil as number, now)}
        </StatusPill>
        <Button size="sm" variant="secondary" onClick={() => setNotify({ pausedUntil: null })}>
          Resume
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="secondary" disabled={!notify.enabled} onClick={() => setNotify({ pausedUntil: now + 60 * 60_000 })}>
        For 1 hour
      </Button>
      <Button size="sm" variant="secondary" disabled={!notify.enabled} onClick={() => setNotify({ pausedUntil: tomorrowMorning(now) })}>
        Until tomorrow
      </Button>
    </div>
  );
}

export function MutedList({ rooms }: { rooms: RoomSummary[] }) {
  const unmute = (room: RoomSummary) =>
    void sidebarActions
      .mute(room.roomId, false)
      .then(() => useUi.getState().toast(`${room.name} will notify again`, "success"))
      .catch(() => useUi.getState().toast("That didn't work. Try again.", "error"));
  if (!rooms.length) {
    return (
      <Card className="flex items-center gap-3 px-4 py-4 text-[13px] text-muted">
        <BellOff size={16} className="shrink-0" />
        No muted conversations. {isPhone() ? "Press and hold" : "Right-click"} a conversation in the sidebar to mute it.
      </Card>
    );
  }
  return (
    <Card>
      {rooms.map((room) => (
        <div key={room.roomId} className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-b-0">
          <RoomAvatar room={room} size={30} />
          <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{room.name}</span>
          <Button size="sm" variant="ghost" onClick={() => unmute(room)}>
            Unmute
          </Button>
        </div>
      ))}
    </Card>
  );
}
