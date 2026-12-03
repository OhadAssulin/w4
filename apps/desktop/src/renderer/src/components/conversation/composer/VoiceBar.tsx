// The composer while a voice message is being made: a live waveform and
// timer while recording, a player to review it, and send / throw away.
import { ArrowUp, Square, Trash2 } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import { Spinner } from "@/components/common/Button";
import type { VoiceRecorder } from "@/core/media/recorder";
import { formatDuration } from "@/core/media/waveform";
import { VoicePlayer } from "../attachments/VoicePlayer";
import type { VoiceState } from "./useVoiceMessage";

const LIVE_BARS = 48;

/** The last few seconds of loudness, scrolling right to left, and the elapsed time. */
function useLiveMeter(recorder: RefObject<VoiceRecorder | null>, active: boolean) {
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: LIVE_BARS }, () => 0));
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let last = 0;
    const tick = (t: number) => {
      const rec = recorder.current;
      if (rec && t - last > 80) {
        last = t;
        setLevels((l) => [...l.slice(1), rec.level()]);
        setElapsed(rec.elapsed());
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, recorder]);
  return { levels, elapsed };
}

interface Props {
  state: VoiceState;
  recorder: RefObject<VoiceRecorder | null>;
  onCancel: () => void;
  onStop: () => void;
  onSend: () => void;
}

export function VoiceBar({ state, recorder, onCancel, onStop, onSend }: Props) {
  const recording = state.kind === "recording";
  const { levels, elapsed } = useLiveMeter(recorder, recording);
  const busy = state.kind === "sending" || state.kind === "starting";
  return (
    <div className="flex items-center gap-2 px-2 py-[7px]" role="group" aria-label="Voice message">
      <button type="button" aria-label="Delete recording" title="Delete" onClick={onCancel} disabled={busy} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-40">
        <Trash2 size={18} />
      </button>
      {state.kind === "review" ? (
        <div className="min-w-0 flex-1 px-1">
          <VoicePlayer src={state.url} attachment={{ ...reviewAttachment, duration: state.clip.duration, waveform: state.clip.waveform }} compact />
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3 px-1">
          <span className="flex items-center gap-2 text-[14px] font-medium text-ink tabular-nums" aria-live="off">
            <span className={`h-2.5 w-2.5 rounded-full bg-danger ${recording ? "animate-pulse" : "opacity-40"}`} aria-hidden="true" />
            {formatDuration(elapsed)}
          </span>
          <div className="flex h-8 min-w-0 flex-1 items-center justify-end gap-[2px] overflow-hidden" aria-hidden="true">
            {levels.map((v, i) => (
              <span key={i} className="w-[3px] shrink-0 rounded-full bg-danger/70 transition-[height] duration-100" style={{ height: `${Math.round(10 + Math.min(1, v) * 90)}%` }} />
            ))}
          </div>
          <span className="sr-only">{recording ? "Recording" : "Starting the microphone"}</span>
        </div>
      )}
      {recording && (
        <button type="button" aria-label="Stop and review" title="Stop and review" onClick={onStop} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-hover">
          <Square size={15} fill="currentColor" />
        </button>
      )}
      <button
        type="button"
        aria-label="Send voice message"
        title="Send"
        onClick={onSend}
        disabled={busy}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-surface transition-colors hover:bg-accent-strong disabled:opacity-60"
      >
        {busy ? <Spinner size={16} /> : <ArrowUp size={19} strokeWidth={1.9} />}
      </button>
    </div>
  );
}

const reviewAttachment = {
  kind: "voice" as const,
  name: "Voice message",
  caption: null,
  mimetype: "audio/webm",
  size: null,
  url: null,
  file: null,
  width: null,
  height: null,
  thumbnail: null,
};
