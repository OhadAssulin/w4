// One voice message (or audio clip) plays at a time: starting one pauses the other.
let current: HTMLMediaElement | null = null;

export function claimPlayback(el: HTMLMediaElement): void {
  if (current && current !== el && !current.paused) current.pause();
  current = el;
}

export function releasePlayback(el: HTMLMediaElement): void {
  if (current === el) current = null;
}

export const PLAYBACK_RATES = [1, 1.5, 2] as const;
export const nextRate = (rate: number) => PLAYBACK_RATES[(PLAYBACK_RATES.indexOf(rate as (typeof PLAYBACK_RATES)[number]) + 1) % PLAYBACK_RATES.length] ?? 1;
