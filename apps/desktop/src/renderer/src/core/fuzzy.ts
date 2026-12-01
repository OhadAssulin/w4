// Tiny fuzzy matcher for the command palette: prefix > word start > subsequence.
export function fuzzyScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80 - Math.min(20, t.length - q.length);
  const words = t.split(/[\s\-_.@:]+/);
  if (words.some((w) => w.startsWith(q))) return 60;
  const idx = t.indexOf(q);
  if (idx >= 0) return 45 - Math.min(15, idx);
  // Subsequence with gap penalty.
  let ti = 0;
  let gaps = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    gaps += found - ti;
    ti = found + 1;
  }
  return Math.max(1, 30 - gaps);
}

export function rank<T>(items: T[], query: string, text: (item: T) => string, limit = 8): T[] {
  return items
    .map((item) => ({ item, score: fuzzyScore(text(item), query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}

export function looksLikeUrl(input: string): boolean {
  const t = input.trim();
  return /^https?:\/\//i.test(t) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t);
}
