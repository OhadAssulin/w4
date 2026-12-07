// Names in a group, WhatsApp style: everyone else gets a colour of their own in
// that conversation (no two the same, as long as there are colours left). Each
// starts from the colour their id hashes to, and takes the next free one if
// someone already has it, so people mostly keep theirs as others come and go.

/** Distinct hues, mixed with the theme's ink so they read on light and dark bubbles. */
const HUES = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2", "#dc2626", "#b7791f", "#65a30d", "#92400e", "#0f766e"] as const;
export const NAME_COLOR_COUNT = HUES.length;

function hash(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Each of `userIds` (everyone but you) → a colour index, distinct until they run out (then they repeat). */
export function assignNameColors(userIds: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  let taken = new Set<number>();
  // A fixed order (not the member list's), so the same people get the same colours on every device.
  for (const id of [...new Set(userIds)].sort()) {
    if (taken.size === HUES.length) taken = new Set();
    let i = hash(id) % HUES.length;
    while (taken.has(i)) i = (i + 1) % HUES.length;
    taken.add(i);
    out.set(id, i);
  }
  return out;
}

/** The CSS colour for index `i` (or, for someone not in the conversation any more, their id's). */
export function nameColor(i: number | undefined, userId: string): string {
  const hue = HUES[(i ?? hash(userId)) % HUES.length] ?? HUES[0];
  return `color-mix(in srgb, ${hue} 82%, var(--w4-ink))`;
}
