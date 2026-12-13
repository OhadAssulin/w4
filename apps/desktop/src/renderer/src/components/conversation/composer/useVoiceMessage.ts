// Recording a voice message: idle → recording → (review) → sent.
import { useCallback, useEffect, useRef, useState } from "react";
import { canRecordVoice, VoiceRecorder, type VoiceClip } from "@/core/media/recorder";
import { sendMedia } from "@/core/matrix/send-media";
import { useUi } from "@/stores/ui";
import { brandName } from "@/core/brand";

export type VoiceState =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "recording" }
  | { kind: "review"; clip: VoiceClip; url: string }
  | { kind: "sending" };

const MIN_MS = 700;

export function useVoiceMessage(roomId: string) {
  const [state, setState] = useState<VoiceState>({ kind: "idle" });
  const recorder = useRef<VoiceRecorder | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const supported = canRecordVoice();

  const reset = useCallback(() => {
    const s = stateRef.current;
    if (s.kind === "review") URL.revokeObjectURL(s.url);
    recorder.current?.cancel();
    recorder.current = null;
    setState({ kind: "idle" });
  }, []);
  // Leaving the conversation throws an unsent recording away.
  useEffect(() => reset, [roomId, reset]);

  const stop = useCallback(async (): Promise<VoiceClip | null> => {
    const rec = recorder.current;
    if (!rec) return null;
    recorder.current = null;
    const clip = await rec.stop();
    if (clip.duration < MIN_MS) {
      useUi.getState().toast("Hold the recording a little longer", "info");
      setState({ kind: "idle" });
      return null;
    }
    return clip;
  }, []);

  const review = useCallback(async () => {
    const clip = await stop();
    if (clip) setState({ kind: "review", clip, url: URL.createObjectURL(clip.blob) });
  }, [stop]);

  const start = useCallback(async () => {
    if (stateRef.current.kind !== "idle") return;
    setState({ kind: "starting" });
    const rec = new VoiceRecorder();
    rec.onLimit = () => void review();
    try {
      await rec.start();
      recorder.current = rec;
      setState({ kind: "recording" });
    } catch {
      rec.cancel();
      setState({ kind: "idle" });
      useUi.getState().toast(`${brandName()} can't use your microphone. Allow it in System Settings → Privacy & Security → Microphone.`, "error");
    }
  }, [review]);

  const send = useCallback(
    async (replyTo?: string) => {
      const s = stateRef.current;
      const clip = s.kind === "review" ? s.clip : s.kind === "recording" ? await stop() : null;
      if (!clip) return;
      if (s.kind === "review") URL.revokeObjectURL(s.url);
      setState({ kind: "sending" });
      try {
        await sendMedia(
          roomId,
          clip.blob,
          { kind: "voice", name: clip.name, mimetype: clip.mimetype, size: clip.blob.size, duration: clip.duration, waveform: clip.waveform },
          { replyTo },
        );
      } catch {
        useUi.getState().toast("Voice message not sent. Check your connection.", "error");
      }
      setState({ kind: "idle" });
    },
    [roomId, stop],
  );

  return { state, supported, start, review, send, cancel: reset, recorder };
}
