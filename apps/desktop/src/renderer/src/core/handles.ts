// Handles: the unique "@name" people find each other by.
import { api, ApiError } from "./api";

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

export type HandleStatus = "empty" | "invalid" | "checking" | "available" | "yours" | "taken" | "unknown";

/** Asks the API whether someone else already has this handle. */
export async function checkHandle(handle: string, myUserId: string | null): Promise<HandleStatus> {
  try {
    const results = await api.searchUsers(handle);
    const owner = results.find((p) => p.handle === handle);
    if (!owner) return "available";
    return owner.userId === myUserId ? "yours" : "taken";
  } catch (err) {
    return err instanceof ApiError && err.status === 400 ? "invalid" : "unknown";
  }
}
