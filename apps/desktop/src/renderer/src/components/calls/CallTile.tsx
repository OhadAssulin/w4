import { MicOff, MonitorUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { Avatar } from "@/components/common/Avatar";
import type { CallParticipant } from "@/core/calls/store";

type VideoTrack = NonNullable<CallParticipant["camera"]>;

function Video({ track, mirror, contain }: { track: VideoTrack; mirror: boolean; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => void track.detach(el);
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={`absolute inset-0 h-full w-full ${contain ? "object-contain" : "object-cover"} ${mirror ? "-scale-x-100" : ""}`}
    />
  );
}

/** One person in the call: camera (or avatar), name, mic state and a speaking ring. */
export function CallTile({ p, name, avatarUrl, screen }: { p: CallParticipant; name: string; avatarUrl: string | null; screen?: boolean }) {
  const track = screen ? p.screen : p.camera;
  return (
    <div
      data-call-tile={p.userId}
      className={`relative min-h-0 overflow-hidden rounded-[12px] bg-stage-2 transition-shadow ${
        p.speaking && !screen ? "shadow-[0_0_0_3px_#8fd19e]" : "shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
      }`}
    >
      {track ? (
        <Video track={track} mirror={p.isLocal && !screen} contain={screen} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Avatar userId={p.userId} name={name} url={avatarUrl} size={72} />
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-16px)] items-center gap-1.5 rounded-[7px] bg-black/55 px-2 py-1 text-[12px] font-medium text-white">
        {screen && <MonitorUp size={12} />}
        <span className="truncate">{screen ? `${name}'s screen` : p.isLocal ? `${name} (you)` : name}</span>
        {!screen && !p.micOn && <MicOff size={12} className="shrink-0 text-stage-danger" aria-label="Muted" />}
      </div>
    </div>
  );
}
