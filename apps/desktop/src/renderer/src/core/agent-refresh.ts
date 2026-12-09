// When to fetch an agent's listing again (for its abilities in the @ menu). Pure.

export const REFRESH_MS = 10 * 60_000;

/** Should this agent's listing be fetched now? `force`: it just joined (still not twice within 5 s). */
export function due(mxid: string, at: Map<string, number>, now: number, force = false): boolean {
  const last = at.get(mxid);
  return last === undefined || (force && now - last > 5_000) || now - last >= REFRESH_MS;
}
