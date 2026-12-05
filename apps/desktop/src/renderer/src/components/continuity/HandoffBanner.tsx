// "Continue from your Mac / iPhone / Android phone": the conversation you
// were in on your other device, and what you'd typed there, one tap away.
import { Laptop, Smartphone, X } from "lucide-react";
import { deviceLabel, shouldOffer } from "@/core/continuity/sync-model";
import { isPhonePlatform } from "../../../../shared/platform";
import { useHandoff } from "@/core/continuity/handoff";
import { useNow } from "@/hooks/useNow";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";

export function HandoffBanner() {
  const offer = useHandoff((s) => s.offer);
  const lastActivity = useHandoff((s) => s.lastActivity);
  const here = useUi((s) => activeRoomId(s.view));
  const room = useRooms((s) => (offer?.roomId ? s.rooms[offer.roomId] : undefined));
  const now = useNow(60_000);
  if (!offer || !room || room.membership !== "join" || !shouldOffer(offer, { roomId: here, lastActivity, now })) return null;
  const Icon = isPhonePlatform(offer.platform) ? Smartphone : Laptop;
  const open = () => {
    useHandoff.getState().dismiss();
    useUi.getState().go({ type: "room", roomId: room.roomId });
    // You were typing there: open on the conversation (a phone would otherwise show its app full screen).
    useUi.getState().openAppIn(room.roomId, null);
  };
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+12px)] z-40 flex justify-center px-3">
      <div role="status" aria-label="Continue from your other device" className="no-drag pointer-events-auto flex max-w-[460px] min-w-0 items-center gap-3 rounded-[16px] border border-line bg-surface py-2 pr-2 pl-3.5 shadow-[0_8px_30px_rgba(30,20,50,0.14)]">
        <Icon size={20} className="shrink-0 text-accent-icon" />
        <button type="button" onClick={open} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[13px] text-muted">Continue from {deviceLabel(offer.platform)}</span>
          <span className="block truncate text-[15px] font-semibold text-ink">
            {room.name}
            {offer.draft && <span className="font-normal text-muted"> · “{offer.draft}”</span>}
          </span>
        </button>
        <button type="button" onClick={open} className="shrink-0 rounded-[10px] bg-accent px-3 py-1.5 text-[14px] font-semibold text-white">
          Open
        </button>
        <button type="button" aria-label="Not now" onClick={() => useHandoff.getState().dismiss()} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-muted hover:bg-hover">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
