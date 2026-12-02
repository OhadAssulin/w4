import { Phone, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, Video } from "lucide-react";
import { joinCall } from "@/components/calls/CallButtons";
import { formatCallDuration } from "@/core/call-history";
import { useCalls } from "@/core/calls/store";
import { messageTime } from "@/core/format";
import type { CallItem } from "@/core/types";
import { useRooms } from "@/stores/rooms";

function describe(item: CallItem, live: boolean): { text: string; tone: "live" | "bad" | "plain"; Icon: typeof Phone } {
  const kind = item.video ? "video call" : "call";
  const Kind = kind[0]!.toUpperCase() + kind.slice(1);
  if (live) return { text: `${item.isMine ? "You" : item.senderName} started a ${kind}`, tone: "live", Icon: item.video ? Video : Phone };
  switch (item.outcome) {
    case "answered":
      return {
        text: item.durationMs ? `${Kind} · ${formatCallDuration(item.durationMs)}` : Kind,
        tone: "plain",
        Icon: item.isMine ? PhoneOutgoing : PhoneIncoming,
      };
    case "declined":
      return { text: `${item.declinedByName ?? "They"} declined the ${kind}`, tone: "plain", Icon: PhoneOff };
    case "no-answer":
      return { text: `${Kind} · No answer`, tone: "plain", Icon: PhoneOutgoing };
    default:
      return { text: `Missed ${kind} from ${item.senderName}`, tone: "bad", Icon: PhoneMissed };
  }
}

/** A call in the timeline: in progress (Join), how long it lasted, or missed (Call back). */
export function CallEventRow({ roomId, item }: { roomId: string; item: CallItem }) {
  const room = useRooms((s) => s.rooms[roomId]);
  const inCall = useCalls((s) => (s.inCall[roomId]?.length ?? 0) > 0);
  const mine = useCalls((s) => s.active?.roomId === roomId);
  const live = item.latest && inCall;
  const { text, tone, Icon } = describe(item, live);
  const callBack = !live && room?.kind === "dm" && (item.outcome === "missed" || item.outcome === "no-answer" || item.outcome === "declined");
  return (
    <div className="my-3 flex justify-center" data-call-event={item.outcome}>
      <div
        className={`flex items-center gap-2.5 rounded-full border py-1.5 pr-1.5 pl-3 text-[13px] ${
          tone === "bad" ? "border-[#f1cfc8] bg-[#fdf3f1] text-[#a2432f]" : tone === "live" ? "border-[#bfe3cb] bg-[#eef8f1] text-[#23683f]" : "border-line bg-surface text-ink-2"
        }`}
      >
        <Icon size={15} />
        <span className="font-medium">{text}</span>
        <span className="text-faint">{messageTime(item.ts)}</span>
        {live && !mine && room && (
          <button type="button" onClick={() => joinCall(room, false)} className="rounded-full bg-[#2f9e5b] px-3 py-1 text-[12px] font-semibold text-white hover:brightness-105">
            Join
          </button>
        )}
        {callBack && room && (
          <button type="button" onClick={() => joinCall(room, item.video)} className="rounded-full bg-lavender px-3 py-1 text-[12px] font-semibold text-accent-strong hover:bg-lavender-row">
            Call back
          </button>
        )}
        {!live && !callBack && <span className="w-1.5" />}
      </div>
    </div>
  );
}
