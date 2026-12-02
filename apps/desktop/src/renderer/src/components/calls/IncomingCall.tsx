import { Phone, PhoneOff, Video } from "lucide-react";
import { Avatar } from "@/components/common/Avatar";
import { declineIncoming } from "@/core/calls/presence";
import { useCalls } from "@/core/calls/store";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { joinCall } from "./CallButtons";

/** "Ava is calling…" with Decline / Accept, while a DM call rings. */
export function IncomingCall() {
  const ring = useCalls((s) => s.incoming);
  const room = useRooms((s) => (ring ? s.rooms[ring.roomId] : undefined));
  if (!ring || !room) return null;
  const caller = room.members.find((m) => m.userId === ring.senderId);
  const name = caller?.name ?? room.name;
  const accept = (video: boolean) => {
    useUi.getState().go({ type: "room", roomId: room.roomId });
    joinCall(room, video);
  };
  return (
    <div role="alertdialog" aria-label={`Incoming call from ${name}`} className="animate-fade-up fixed right-6 bottom-6 z-50 w-[320px] rounded-[16px] bg-[#1f1c25] p-4 text-white shadow-[0_24px_60px_-20px_rgba(20,10,40,0.6)]">
      <div className="flex items-center gap-3">
        <span className="animate-pulse rounded-full ring-2 ring-[#8fd19e]">
          <Avatar userId={ring.senderId} name={name} url={caller?.avatarUrl ?? null} size={44} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{name}</p>
          <p className="text-[13px] text-white/65">{ring.video ? "Incoming video call…" : "Incoming call…"}</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => void declineIncoming()} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-danger text-[13px] font-semibold hover:brightness-95">
          <PhoneOff size={16} /> Decline
        </button>
        <button type="button" onClick={() => accept(false)} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#2f9e5b] text-[13px] font-semibold hover:brightness-105">
          <Phone size={16} /> Accept
        </button>
        {ring.video && (
          <button type="button" aria-label="Accept with video" title="Accept with video" onClick={() => accept(true)} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2f9e5b] hover:brightness-105">
            <Video size={17} />
          </button>
        )}
      </div>
    </div>
  );
}
