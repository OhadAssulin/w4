// Screenshot harness hooks (only active when the main process runs with W4_SCREENSHOT).
import { useEffect } from "react";
import { bridge } from "@/core/config";
import { runStep } from "./steps";

export function useHarness(): void {
  useEffect(() => {
    if (!bridge.config.harness) return;
    window.__w4harness = {
      ready: () => true,
      run: (step: string) => runStep(step),
    };
  }, []);
}
