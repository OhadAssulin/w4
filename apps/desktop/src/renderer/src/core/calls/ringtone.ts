// A soft two-tone ring, synthesised (no audio files to ship).
let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function chirp(at: number, freq: number): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.12, at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.4);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.45);
}

function ring(): void {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  chirp(t, 880);
  chirp(t + 0.18, 660);
  chirp(t + 0.6, 880);
  chirp(t + 0.78, 660);
}

export function startRinging(): void {
  if (timer) return;
  ctx ??= new AudioContext();
  void ctx.resume().catch(() => undefined);
  ring();
  timer = setInterval(ring, 3000);
}

export function stopRinging(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
