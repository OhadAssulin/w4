import { Phone, Video } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { startCall } from "@/core/calls/controller";
import { useCalls } from "@/core/calls/store";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";

const NOBODY: string[] = [];

export function joinCall(room: RoomSummary, video: boolean): void {
  // Ring in DMs; groups get a "call started" notice instead.
  void startCall(room.roomId, { video, ring: room.kind === "dm", oneToOne: room.kind === "dm" }).catch((err: Error) => {
    console.error("[w4] call failed:", err);
    useUi.getState().toast(err.message || "Couldn't start the call. Try again.", "error");
  });
}

/** Header buttons: start a voice/video call, or join the one already running. */
export function CallButtons({ room }: { room: RoomSummary }) {
  const inMyCall = useCalls((s) => s.active?.roomId === room.roomId);
  const inCall = useCalls((s) => s.inCall[room.roomId] ?? NOBODY);
  if (room.kind === "agent" || room.membership !== "join" || inMyCall) return null;
  if (inCall.length > 0) {
    return (
      <button
        type="button"
        onClick={() => joinCall(room, false)}
        className="flex h-9 items-center gap-1.5 rounded-full bg-[#2f9e5b] px-3.5 text-[13px] font-semibold text-white hover:brightness-105"
      >
        <Phone size={15} /> Join call · {inCall.length}
      </button>
    );
  }
  return (
    <div className="flex items-center gap-0.5">
      <IconButton label="Start a voice call" onClick={() => joinCall(room, false)} className="h-9 w-9">
        <Phone size={19} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Start a video call" onClick={() => joinCall(room, true)} className="h-9 w-9">
        <Video size={20} strokeWidth={1.7} />
      </IconButton>
    </div>
  );
}
