import { useEffect, useState } from "react";
import { checkHandle, HANDLE_RE, type HandleStatus } from "@/core/handles";

/** Debounced live availability for a handle being typed. */
export function useHandleAvailability(handle: string, myUserId: string | null, currentHandle: string | null): HandleStatus {
  const [status, setStatus] = useState<HandleStatus>("empty");
  useEffect(() => {
    if (!handle) {
      setStatus("empty");
      return;
    }
    if (!HANDLE_RE.test(handle)) {
      setStatus("invalid");
      return;
    }
    if (currentHandle && handle === currentHandle) {
      setStatus("yours");
      return;
    }
    setStatus("checking");
    let live = true;
    const t = setTimeout(() => {
      void checkHandle(handle, myUserId).then((s) => live && setStatus(s));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle, myUserId, currentHandle]);
  return status;
}

export function handleHint(status: HandleStatus, handle: string): { text: string; tone: "ok" | "bad" | "muted" } | null {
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
    case "unknown":
      return { text: "We'll check this handle when you continue.", tone: "muted" };
    default:
      return null;
  }
}
