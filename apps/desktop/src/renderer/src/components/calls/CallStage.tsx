import { Lock, LockOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { useCalls, type CallParticipant } from "@/core/calls/store";
import { firstName } from "@/core/format";
import type { RoomSummary } from "@/core/types";
import { useSession } from "@/stores/session";
import { CallControls } from "./CallControls";
import { CallTile } from "./CallTile";

function useDuration(startedAt: number | undefined): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!startedAt) return "";
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function useNames(room: RoomSummary) {
  const myName = useSession((s) => s.displayName);
  const myAvatar = useSession((s) => s.avatarUrl);
  return (p: CallParticipant) => {
    // room.members never includes me.
    if (p.isLocal) return { name: firstName(myName || "You"), avatarUrl: myAvatar };
    const m = room.members.find((x) => x.userId === p.userId);
    return { name: m ? firstName(m.name) : p.userId, avatarUrl: m?.avatarUrl ?? null };
  };
}

function StatusLine({ room }: { room: RoomSummary }) {
  const active = useCalls((s) => s.active);
  const participants = useCalls((s) => s.participants);
  const duration = useDuration(active?.startedAt);
  const encrypted = participants.length > 0 && participants.every((p) => p.encrypted);
  const status = active?.status === "connecting" ? "Connecting…" : active?.status === "reconnecting" ? "Reconnecting…" : duration;
  return (
    <div className="flex items-center gap-2 text-[13px] text-white/75">
      <span className="h-2 w-2 rounded-full bg-[#8fd19e]" />
      <span className="font-medium text-white">{room.name}</span>
      <span>· {status}</span>
      <span className="ml-auto flex items-center gap-1" title={encrypted ? "Audio and video are end-to-end encrypted" : "Setting up encryption…"}>
        {encrypted ? <Lock size={13} /> : <LockOpen size={13} />}
        {encrypted ? "End-to-end encrypted" : "Securing…"}
      </span>
    </div>
  );
}

/** The call, beside the chat: screen shares on top, then everyone's tiles, then controls. */
export function CallStage({ room, hasApp }: { room: RoomSummary; hasApp: boolean }) {
  const participants = useCalls((s) => s.participants);
  const names = useNames(room);
  const screens = participants.filter((p) => p.screen);
  const alone = participants.length <= 1;
  // room.members never includes me.
  const others = room.members.filter((m) => m.membership === "join" && !m.isAgent).length;
  const cols = participants.length <= 1 ? 1 : participants.length <= 4 ? 2 : 3;
  return (
    <section aria-label="Call" className="flex min-w-0 flex-1 flex-col gap-4 bg-[#1f1c25] p-5">
      <StatusLine room={room} />
      {screens.map((p) => (
        <div key={`s-${p.identity}`} className="flex min-h-0 flex-[2]">
          <div className="flex min-h-0 flex-1 [&>div]:flex-1">
            <CallTile p={p} screen {...names(p)} />
          </div>
        </div>
      ))}
      <div className="grid min-h-0 flex-1 gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "minmax(0, 1fr)" }}>
        {participants.map((p) => (
          <CallTile key={p.identity} p={p} {...names(p)} />
        ))}
      </div>
      {alone && (
        <p className="text-center text-[13px] text-white/60">
          {others > 0 ? (room.kind === "dm" ? `Calling ${room.name}…` : "Waiting for others to join…") : "You're the only one here."}
        </p>
      )}
      <CallControls hasApp={hasApp} />
    </section>
  );
}

/** Slim call bar shown above the app while you look at it during a call. */
export function CallStrip({ room }: { room: RoomSummary }) {
  const participants = useCalls((s) => s.participants);
  const names = useNames(room);
  return (
    <div aria-label="Call" className="flex shrink-0 items-center gap-3 bg-[#1f1c25] px-4 py-2.5">
      <div className="flex -space-x-1.5">
        {participants.map((p) => (
          <span key={p.identity} className={`rounded-full ring-2 ${p.speaking ? "ring-[#8fd19e]" : "ring-[#1f1c25]"}`}>
            <Avatar userId={p.userId} name={names(p).name} url={names(p).avatarUrl} size={28} />
          </span>
        ))}
      </div>
      <span className="min-w-0 flex-1 truncate text-[13px] text-white/80">In call · {participants.length} {participants.length === 1 ? "person" : "people"}</span>
      <CallControls hasApp compact />
    </div>
  );
}
