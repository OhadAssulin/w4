// Before the app quits, finish sending any message still being encrypted/sent.
import { useEffect } from "react";
import { bridge } from "@/core/config";
import { flushPendingSends } from "@/core/matrix/pending";

export function useFlushOnQuit(): void {
  useEffect(() => bridge.onBeforeQuit(() => flushPendingSends(9_000)), []);
}
