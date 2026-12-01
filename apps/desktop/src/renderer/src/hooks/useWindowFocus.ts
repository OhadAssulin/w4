import { useEffect } from "react";
import { bridge } from "@/core/config";
import { useUi } from "@/stores/ui";

export function useWindowFocus(): void {
  useEffect(() => {
    useUi.getState().set({ focused: document.hasFocus() || bridge.config.harness });
    return bridge.onFocusChange((focused) => useUi.getState().set({ focused }));
  }, []);
}
