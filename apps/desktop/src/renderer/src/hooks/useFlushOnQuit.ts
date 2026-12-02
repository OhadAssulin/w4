// Before the app quits, finish sending any message still being encrypted/sent,
// and leave a call cleanly so others see us go right away.
import { useEffect } from "react";
import { bridge } from "@/core/config";
import { leaveCall } from "@/core/calls/controller";
import { flushPendingSends } from "@/core/matrix/pending";

export function useFlushOnQuit(): void {
  useEffect(() => bridge.onBeforeQuit(() => Promise.all([flushPendingSends(9_000), leaveCall()])), []);
}
