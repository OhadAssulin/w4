// Waveform bars: a voice message's shape, filled up to where playback is.
// Click or drag (or arrow keys) to seek.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { resample } from "@/core/media/waveform";

interface Props {
  levels: number[];
  /** 0–1 of the way through. */
  progress: number;
  bars?: number;
  onSeek?: (fraction: number) => void;
  label?: string;
  className?: string;
}

export function Waveform({ levels, progress, bars = 40, onSeek, label = "Seek", className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const points = resample(levels, bars);
  const at = (e: PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (r && onSeek) onSeek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  const key = (e: KeyboardEvent) => {
    if (!onSeek) return;
    if (e.key === "ArrowRight") onSeek(Math.min(1, progress + 0.05));
    else if (e.key === "ArrowLeft") onSeek(Math.max(0, progress - 0.05));
    else return;
    e.preventDefault();
  };
  return (
    <div
      ref={ref}
      role={onSeek ? "slider" : undefined}
      aria-label={onSeek ? label : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      tabIndex={onSeek ? 0 : undefined}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (!onSeek) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && at(e)}
      className={`flex h-8 min-w-0 flex-1 items-center gap-[2px] rounded-[6px] outline-none focus-visible:shadow-[var(--w4-focus)] ${onSeek ? "cursor-pointer" : ""} ${className}`}
    >
      {points.map((v, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`min-w-[2px] flex-1 rounded-full transition-colors duration-150 ${i / bars < progress ? "bg-accent" : "bg-accent-soft/45"}`}
          style={{ height: `${Math.round(18 + Math.min(1, v) * 82)}%` }}
        />
      ))}
    </div>
  );
}
