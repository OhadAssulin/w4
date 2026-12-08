// Photos and videos in the conversation: shown inline at their own shape,
// opened full-window on click. Videos show their poster frame and load only
// when played.
import { ImageOff, Maximize2, Play } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/common/Button";
import { formatDuration } from "@/core/media/waveform";
import type { Attachment } from "@/core/types";
import { useMediaSrc } from "./media-src";
import { MediaViewer } from "./MediaViewer";

const MAX_W = 320;
const MAX_H = 380;

/** Display size inside a bubble, keeping the media's shape. */
export function fitSize(width: number | null, height: number | null): { width: number; height: number } {
  if (!width || !height) return { width: MAX_W, height: Math.round(MAX_W * 0.66) };
  const scale = Math.min(1, MAX_W / width, MAX_H / height);
  return { width: Math.max(140, Math.round(width * scale)), height: Math.max(90, Math.round(height * scale)) };
}

function Unavailable({ width, height, what }: { width: number; height: number; what: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-[14px] bg-hover text-[12px] text-muted" style={{ width, height }}>
      <ImageOff size={20} />
      {what} isn't available
    </div>
  );
}

export function ImageAttachment({ a, sender }: { a: Attachment; sender?: string }) {
  const { src, failed } = useMediaSrc(a, true);
  const [open, setOpen] = useState(false);
  const size = fitSize(a.width, a.height);
  if (failed) return <Unavailable {...size} what="This photo" />;
  return (
    <>
      {src ? (
        <button type="button" aria-label={`Open ${a.caption ?? a.name}`} onClick={() => setOpen(true)} className="block overflow-hidden rounded-[14px]">
          <img src={src} alt={a.caption ?? a.name} draggable={false} className="block object-cover transition-transform duration-300 hover:scale-[1.015]" style={size} />
        </button>
      ) : (
        <div className="skeleton rounded-[14px]" style={size} />
      )}
      {open && src && <MediaViewer a={a} src={src} sender={sender} onClose={() => setOpen(false)} />}
    </>
  );
}

export function VideoAttachment({ a, sender }: { a: Attachment; sender?: string }) {
  const poster = useMediaSrc(a.thumbnail, true);
  const video = useMediaSrc(a, false);
  const [playing, setPlaying] = useState(false);
  const [full, setFull] = useState(false);
  const size = fitSize(a.width ?? a.thumbnail?.width ?? null, a.height ?? a.thumbnail?.height ?? null);
  if (video.failed) return <Unavailable {...size} what="This video" />;

  const play = async () => {
    if (await video.load()) setPlaying(true);
  };
  return (
    <div className="group/video relative overflow-hidden rounded-[14px] bg-black" style={size}>
      {playing && video.src ? (
        <video src={video.src} poster={poster.src ?? undefined} controls autoPlay playsInline className="block h-full w-full bg-black object-contain" />
      ) : (
        <button type="button" aria-label={`Play ${a.caption ?? a.name}`} onClick={() => void play()} className="relative block h-full w-full">
          {poster.src ? <img src={poster.src} alt="" draggable={false} className="h-full w-full object-cover opacity-90" /> : <span className="absolute inset-0" style={{ background: "linear-gradient(135deg, var(--w4-stage-3), var(--w4-stage))" }} />}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform group-hover/video:scale-110">
              {video.loading ? <Spinner size={22} /> : <Play size={24} fill="currentColor" className="ml-1" />}
            </span>
          </span>
          {a.duration ? (
            <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">{formatDuration(a.duration)}</span>
          ) : null}
        </button>
      )}
      <button
        type="button"
        aria-label="Full screen"
        title="Full screen"
        onClick={() => void video.load().then((url) => url && setFull(true))}
        className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover/video:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100"
      >
        <Maximize2 size={15} />
      </button>
      {full && video.src && <MediaViewer a={a} src={video.src} sender={sender} onClose={() => setFull(false)} />}
    </div>
  );
}
