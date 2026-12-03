// Loudness over time for voice messages, and the Matrix wire format for it
// (MSC1767 extensible audio: integers 0–1024).

/** Peak of each of `bars` equal slices of `samples` (0–1), normalized so the loudest bar is 1. */
export function bucketLevels(samples: number[], bars: number): number[] {
  if (!samples.length || bars <= 0) return Array.from({ length: Math.max(0, bars) }, () => 0);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const start = Math.floor((i * samples.length) / bars);
    const end = Math.max(start + 1, Math.floor(((i + 1) * samples.length) / bars));
    let peak = 0;
    for (let j = start; j < end && j < samples.length; j++) peak = Math.max(peak, samples[j] ?? 0);
    out.push(peak);
  }
  const max = Math.max(...out);
  return max > 0 ? out.map((v) => v / max) : out;
}

export const toMatrixWaveform = (levels: number[]): number[] => levels.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1024));

export function fromMatrixWaveform(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const nums = raw.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!nums.length) return null;
  const max = Math.max(1024, ...nums);
  return nums.map((v) => Math.max(0, v) / max);
}

/** Resamples a waveform to `bars` points for drawing (any input length). */
export function resample(levels: number[], bars: number): number[] {
  if (levels.length === bars) return levels;
  if (!levels.length) return Array.from({ length: bars }, () => 0.15);
  return Array.from({ length: bars }, (_, i) => levels[Math.min(levels.length - 1, Math.floor((i * levels.length) / bars))] ?? 0);
}

/** "0:07", "12:34", "1:02:03". */
export function formatDuration(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms < 0) return "0:00";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
