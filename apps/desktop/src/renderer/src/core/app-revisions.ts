// Apps their agent changed in place (an edit of the card with a w4.revision):
// what changed, when, for whom, and whether Undo applies. Pure (unit tested).
import { AppRevision, W4 } from "@w4/events";
import type { AppRevisionView } from "./types";

/** How long "Noa is putting back the previous version…" shows at most. */
export const UNDO_PENDING_MS = 60_000;

/** The revision on a card's current content, with its edit (the replacing event). Null: never changed. */
export function appRevisionView(content: Record<string, unknown>, edit: { id: string; ts: number } | null, nameOf: (userId: string) => string): AppRevisionView | null {
  if (!edit) return null;
  const parsed = AppRevision.safeParse(content[W4.REVISION_KEY]);
  if (!parsed.success) return null;
  const r = parsed.data;
  return {
    n: r.n,
    ...(r.from !== undefined ? { from: r.from } : {}),
    ...(r.restores !== undefined ? { restores: r.restores } : {}),
    ...(r.by ? { by: r.by, byName: nameOf(r.by) } : {}),
    note: r.note,
    editId: edit.id,
    editedAt: edit.ts,
  };
}

/** "just now", "2 min ago", "3 h ago", "yesterday", "4 days ago". */
export function agoLabel(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** "Changed by Noa · 2 min ago" (a put-back version: "Put back by Noa · …"). */
export function changedLabel(rev: AppRevisionView, agentName: string, now: number): string {
  return `${rev.restores !== undefined ? "Put back" : "Changed"} by ${agentName} · ${agoLabel(rev.editedAt, now)}`;
}

/** What it was for: "for Ben: Added a price filter". */
export function changedDetail(rev: AppRevisionView): string {
  const who = rev.byName ? `for ${rev.byName}` : "";
  return [who, rev.note].filter(Boolean).join(": ");
}

/** Undo puts back the version this one came from; the original (or a put-back original) has none. */
export const canUndo = (rev: AppRevisionView | undefined): rev is AppRevisionView => rev?.from !== undefined;

/** Undo is on its way: asked for revision `asked` less than a minute ago, and the app hasn't changed since. */
export function undoPending(asked: { at: number; n: number } | undefined, rev: AppRevisionView | undefined, now: number): boolean {
  return Boolean(asked && now - asked.at < UNDO_PENDING_MS && (rev?.n ?? 0) === asked.n);
}
