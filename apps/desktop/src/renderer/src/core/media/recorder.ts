// Voice messages: records the microphone with MediaRecorder (Opus where the
// platform has it), meters loudness while recording for the live waveform,
// and hands back the clip with its duration and waveform.
import { bucketLevels } from "./waveform";

export const MAX_VOICE_MS = 10 * 60_000;
const WAVEFORM_BARS = 64;
const SAMPLE_MS = 50;
const TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];

export interface VoiceClip {
  blob: Blob;
  mimetype: string;
  name: string;
  duration: number;
  waveform: number[];
}

export const canRecordVoice = () =>
  typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

function extensionOf(mimetype: string): string {
  if (mimetype.includes("ogg")) return "ogg";
  if (mimetype.includes("mp4")) return "m4a";
  return "webm";
}

export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audio: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: Blob[] = [];
  private samples: number[] = [];
  private meter: ReturnType<typeof setInterval> | null = null;
  private limit: ReturnType<typeof setTimeout> | null = null;
  private startedAt = 0;
  private live = 0;
  /** Called when the recording hits the length limit. */
  onLimit: (() => void) | null = null;

  /** Asks for the microphone and starts recording. Throws if it isn't allowed. */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType, audioBitsPerSecond: 48_000 } : undefined);
    this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.audio = new AudioContext();
    this.analyser = this.audio.createAnalyser();
    this.analyser.fftSize = 1024;
    this.audio.createMediaStreamSource(this.stream).connect(this.analyser);
    const buf = new Float32Array(this.analyser.fftSize);
    this.meter = setInterval(() => {
      this.analyser?.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      // RMS, lifted so quiet speech still shows.
      this.live = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      this.samples.push(this.live);
    }, SAMPLE_MS);
    this.limit = setTimeout(() => this.onLimit?.(), MAX_VOICE_MS);
    this.recorder.start(250);
    this.startedAt = performance.now();
  }

  /** Current loudness, 0–1, for the live meter. */
  level(): number {
    return this.live;
  }

  elapsed(): number {
    return this.startedAt ? performance.now() - this.startedAt : 0;
  }

  /** Stops and returns the clip. */
  async stop(): Promise<VoiceClip> {
    const recorder = this.recorder;
    if (!recorder) throw new Error("Not recording");
    const duration = this.elapsed();
    const stopped = new Promise<void>((resolve) => recorder.addEventListener("stop", () => resolve(), { once: true }));
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    const mimetype = (recorder.mimeType || "audio/webm").split(";")[0] as string;
    const clip: VoiceClip = {
      blob: new Blob(this.chunks, { type: mimetype }),
      mimetype,
      name: `Voice message.${extensionOf(mimetype)}`,
      duration,
      waveform: bucketLevels(this.samples, WAVEFORM_BARS),
    };
    this.release();
    return clip;
  }

  /** Throws the recording away. */
  cancel(): void {
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    this.release();
  }

  private release(): void {
    if (this.meter) clearInterval(this.meter);
    if (this.limit) clearTimeout(this.limit);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.audio?.close().catch(() => undefined);
    this.stream = null;
    this.recorder = null;
    this.audio = null;
    this.analyser = null;
    this.meter = null;
    this.limit = null;
    this.startedAt = 0;
    this.chunks = [];
    this.samples = [];
  }
}
