// Address normalisation and history search: the desktop main process's rules (shared/search.ts).
import type { HistoryHit } from "../../../desktop/src/shared/ipc";
import { rankVisits, type Visit } from "../../../desktop/src/shared/search";

export { normalizeUrl, type Visit } from "../../../desktop/src/shared/search";

export function searchVisits(visits: Map<string, Visit>, query: string, limit = 8): HistoryHit[] {
  return rankVisits(visits.values(), query).slice(0, limit);
}
