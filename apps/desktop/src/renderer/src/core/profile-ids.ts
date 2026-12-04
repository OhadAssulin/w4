// Profile ids: readable, stable, unique.

/** Pure: a readable id from a name ("Side project" → "side-project"; "side-project-k3" if that one is taken). */
export function profileId(name: string, taken: string[]): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "profile";
  let id = base;
  while (taken.includes(id)) id = `${base}-${Math.random().toString(36).slice(2, 5)}`;
  return id;
}
