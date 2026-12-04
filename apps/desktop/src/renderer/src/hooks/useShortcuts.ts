import { useEffect } from "react";
import { bridge } from "@/core/config";
import { currentProfiles, switchProfile } from "@/core/profiles";
import { useUi, type Layout } from "@/stores/ui";

const LAYOUTS: Record<string, Layout> = { "1": "chat", "2": "split", "3": "app" };

/** ⌘T open box, ⌘K palette, ⌘N new conversation, ⌘1/2/3 layouts, ⌘, settings, ⌘\ sidebar, Esc closes panels. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "t" && !e.shiftKey) {
        e.preventDefault();
        ui.set({ launcherOpen: !ui.launcherOpen, paletteOpen: false });
        return;
      }
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.set({ paletteOpen: !ui.paletteOpen, launcherOpen: false });
        return;
      }
      if (ui.modal || ui.paletteOpen || ui.launcherOpen) return;
      // ⌃1…⌃9 switch profiles, like spaces in Arc (⌘1/2/3 stay the layouts).
      if (e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const target = currentProfiles()[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          switchProfile(target.id);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        ui.set({ modal: { type: "new-conversation" } });
      } else if (mod && LAYOUTS[e.key] && ui.view.type === "room") {
        e.preventDefault();
        const roomId = ui.view.roomId;
        const layout = LAYOUTS[e.key] as Layout;
        if (layout === "chat" || ui.openApp[roomId]) ui.setLayout(roomId, layout);
        else window.dispatchEvent(new CustomEvent("w4:layout", { detail: layout }));
      } else if (mod && e.key === ",") {
        e.preventDefault();
        ui.go({ type: "settings" });
      } else if (mod && e.key === "\\") {
        e.preventDefault();
        // Arc / Dia: dock the sidebar, or undock it (it slides out at the left edge).
        ui.setSidebarMode(ui.sidebarMode === "docked" ? "undocked" : "docked");
      } else if (e.key === "Escape" && ui.permissionsOpen) {
        ui.set({ permissionsOpen: false });
      }
    };
    window.addEventListener("keydown", onKey);
    // While a website has focus the main process catches these and sends them here.
    const off = bridge.oldWeb.onShortcut(({ key, shift }) => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: shift, metaKey: true, ctrlKey: false, bubbles: true }));
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      off();
    };
  }, []);
}
