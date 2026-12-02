// Handles: the unique "@name" people find each other by.
import { api, ApiError } from "./api";

export { HANDLE_RE, handleFromEmail, nameFromEmail, normalizeHandle, suggestHandle } from "./handle-text";

export type HandleStatus = "empty" | "invalid" | "checking" | "available" | "yours" | "taken" | "reserved" | "unknown";

/** Asks the API whether this handle is free, ours, taken or reserved (same rules as saving). */
export async function checkHandle(handle: string): Promise<{ status: HandleStatus; reason?: string }> {
  try {
    return await api.checkHandle(handle);
  } catch (err) {
    return { status: err instanceof ApiError && err.status === 400 ? "invalid" : "unknown" };
  }
}
