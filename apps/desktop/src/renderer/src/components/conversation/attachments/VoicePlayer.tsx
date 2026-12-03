// Voice messages and audio clips: play/pause, a waveform to seek on, time
// and playback speed. One plays at a time.
import { Mic, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/common/Button";
import { claimPlayback, nextRate, releasePlayback } from "@/core/media/playback";
import { formatDuration } from "@/core/media/waveform";
import type { Attachment } from "@/core/types";
import { useMediaSrc } from "./media-src";
import { Waveform } from "./Waveform";

export interface PlayerSource {
  /** A blob: URL you already have (e.g. a recording before it's sent). */
  src?: string | null;
  attachment?: Attachment;
}

export function VoicePlayer({ src: given, attachment: a, compact = false }: PlayerSource & { compact?: boolean }) {
  const media = useMediaSrc(given || !a ? null : a, true);
  const src = given ?? media.src;
  const el = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [known, setKnown] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  const duration = a?.duration ?? known ?? 0;

  // Smooth progress while playing (timeupdate only fires a few times a second).
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      if (el.current) setPosition(el.current.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  useEffect(() => {
    const audio = el.current;
    return () => {
      if (audio) releasePlayback(audio);
    };
  }, []);

  const toggle = async () => {
    const audio = el.current;
    if (!audio || !src) return;
    if (!audio.paused) return audio.pause();
    claimPlayback(audio);
    audio.playbackRate = rate;
    await audio.play().catch(() => undefined);
  };
  const seek = (fraction: number) => {
    const audio = el.current;
    if (!audio || !duration) return;
    audio.currentTime = (fraction * duration) / 1000;
    setPosition(fraction * duration);
  };
  const changeRate = () => {
    const next = nextRate(rate);
    setRate(next);
    if (el.current) el.current.playbackRate = next;
  };

  const progress = duration ? Math.min(1, position / duration) : 0;
  const voice = !a || a.kind === "voice";
  return (
    <div className={`flex items-center gap-2.5 ${compact ? "w-full" : "w-[300px] max-w-full"}`}>
      <button
        type="button"
        aria-label={playing ? "Pause" : voice ? "Play voice message" : `Play ${a?.name}`}
        disabled={!src}
        onClick={() => void toggle()}
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-transform hover:scale-[1.04] disabled:opacity-70"
      >
        {!src ? <Spinner size={16} /> : playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
        {voice && !compact && (
          <span className="absolute -right-0.5 -bottom-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-surface bg-accent-strong" aria-hidden="true">
            <Mic size={9} strokeWidth={2.6} />
          </span>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <Waveform levels={a?.waveform ?? []} progress={progress} onSeek={src ? seek : undefined} label="Seek in voice message" />
        <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted tabular-nums">
          <span>{playing || position > 0 ? formatDuration(position) : formatDuration(duration)}</span>
          {(playing || rate !== 1) && (
            <button type="button" onClick={changeRate} aria-label="Playback speed" className="rounded-full bg-hover px-1.5 font-semibold text-ink-2">
              {rate}×
            </button>
          )}
        </div>
      </div>
      <audio
        ref={el}
        src={src ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setKnown(e.currentTarget.duration * 1000)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPosition(0);
        }}
      />
    </div>
  );
}
