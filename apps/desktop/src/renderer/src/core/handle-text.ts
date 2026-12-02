// Handle text helpers with no I/O: normalising and suggesting handles and names.

export const HANDLE_RE = /^[a-z0-9_.]{3,24}$/;

/** Lower-cases and drops characters a handle can't contain. */
export function normalizeHandle(input: string): string {
  return input
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_.]/g, "")
    .slice(0, 24);
}

/** "Maya Roth" → "maya.roth" */
export function suggestHandle(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9_.]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 24);
  return base.length >= 3 ? base : "";
}

/** "ohad.assulin+w4@example.com" → "ohad.assulin" */
export function handleFromEmail(email: string | null | undefined): string {
  return suggestHandle((email ?? "").split("@")[0]?.split("+")[0]?.replace(/[-_]+/g, ".") ?? "");
}

/** "ohad.assulin@example.com" → "Ohad Assulin" */
export function nameFromEmail(email: string | null | undefined): string {
  const local = (email ?? "").split("@")[0]?.split("+")[0] ?? "";
  return local
    .split(/[._-]+/)
    .filter((w) => /^[a-z]/i.test(w))
    .map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}
