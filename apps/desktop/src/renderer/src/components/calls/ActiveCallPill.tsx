import { Mic, MicOff, PhoneOff } from "lucide-react";
import { leaveCall, setMic } from "@/core/calls/controller";
import { useCalls } from "@/core/calls/store";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

/** While in a call and looking elsewhere: a pill to get back, mute or hang up. */
export function ActiveCallPill() {
  const active = useCalls((s) => s.active);
  const room = useRooms((s) => (active ? s.rooms[active.roomId] : undefined));
  const viewing = useUi((s) => s.view.type === "room" && s.view.roomId === active?.roomId);
  if (!active || !room || viewing) return null;
  return (
    <div className="no-drag fixed top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#1f1c25] py-1 pr-1 pl-3 text-[13px] text-white shadow-lg">
      <span className="mr-1 h-2 w-2 rounded-full bg-[#8fd19e]" />
      <button type="button" onClick={() => useUi.getState().go({ type: "room", roomId: room.roomId })} className="max-w-[220px] truncate px-1 font-medium hover:underline">
        In call · {room.name}
      </button>
      <button type="button" aria-label={active.micOn ? "Mute" : "Unmute"} onClick={() => void setMic(!active.micOn)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15">
        {active.micOn ? <Mic size={14} /> : <MicOff size={14} />}
      </button>
      <button type="button" aria-label="Leave call" onClick={() => void leaveCall()} className="flex h-7 w-7 items-center justify-center rounded-full bg-danger hover:brightness-95">
        <PhoneOff size={14} />
      </button>
    </div>
  );
}
