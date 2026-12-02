import { useEffect, useState } from "react";
import { checkHandle, HANDLE_RE, type HandleStatus } from "@/core/handles";

export interface HandleAvailability {
  status: HandleStatus;
  /** Server's explanation when the handle is reserved. */
  reason?: string;
}

/** Debounced live availability for a handle being typed. */
export function useHandleAvailability(handle: string, currentHandle: string | null): HandleAvailability {
  const [result, setResult] = useState<HandleAvailability>({ status: "empty" });
  useEffect(() => {
    if (!handle) return setResult({ status: "empty" });
    if (!HANDLE_RE.test(handle)) return setResult({ status: "invalid" });
    if (currentHandle && handle === currentHandle) return setResult({ status: "yours" });
    setResult({ status: "checking" });
    let live = true;
    const t = setTimeout(() => {
      void checkHandle(handle).then((r) => live && setResult(r));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle, currentHandle]);
  return result;
}

export function handleHint({ status, reason }: HandleAvailability, handle: string): { text: string; tone: "ok" | "bad" | "muted" } | null {
  switch (status) {
    case "invalid":
      return { text: "3–24 characters: lowercase letters, numbers, dots or underscores.", tone: "bad" };
    case "checking":
      return { text: "Checking…", tone: "muted" };
    case "available":
    case "yours":
      return { text: `✓ @${handle} is yours`, tone: "ok" };
    case "taken":
      return { text: `@${handle} is taken. Try another.`, tone: "bad" };
    case "reserved":
      return { text: `${reason ?? "That handle is reserved."} Try another.`, tone: "bad" };
    case "unknown":
      return { text: "We'll check this handle when you continue.", tone: "muted" };
    default:
      return null;
  }
}
