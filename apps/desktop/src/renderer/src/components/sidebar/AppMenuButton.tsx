// The "⋯" at the top of the sidebar, by the window's buttons (like Dia): W4's
// own menu. New conversation, open or search, People and the Agent Store, the
// sidebar, title bars and websites' address bar, Settings.
import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/common/Button";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { shortcutHint } from "@/core/shortcuts";
import { useUi } from "@/stores/ui";
import { useBrand } from "@/core/brand";

function items(): MenuItem[] {
  const ui = useUi.getState();
  return [
    { label: "New conversation", hint: "⌘N", onSelect: () => ui.set({ modal: { type: "new-conversation" } }) },
    { label: "Open a person, agent or website", hint: "⌘T", onSelect: () => ui.set({ launcherOpen: true }) },
    { label: "Search…", hint: "⌘K", onSelect: () => ui.set({ paletteOpen: true }) },
    { label: "People", divider: true, onSelect: () => ui.go({ type: "people" }) },
    { label: "Agent Store", onSelect: () => ui.go({ type: "store" }) },
    {
      label: ui.sidebarMode === "docked" ? "Undock the sidebar" : "Dock the sidebar",
      hint: "⌘\\",
      divider: true,
      onSelect: () => ui.setSidebarMode(ui.sidebarMode === "docked" ? "undocked" : "docked"),
    },
    { label: ui.addressBar ? "Hide websites' address bar" : "Show websites' address bar", hint: shortcutHint("toggle-address-bar"), onSelect: () => ui.setAddressBar(!ui.addressBar) },
    // Your shortcut does the one you're looking at (a conversation's, or a website's).
    {
      label: ui.titleBar === "docked" ? "Hide conversations' title bar" : "Keep conversations' title bar shown",
      hint: ui.view.type === "room" ? shortcutHint("toggle-title-bar") : undefined,
      onSelect: () => ui.setTitleBar(ui.titleBar === "docked" ? "undocked" : "docked"),
    },
    {
      label: ui.siteTitleBar === "docked" ? "Hide websites' title bar" : "Keep websites' title bar shown",
      hint: ui.view.type === "oldweb" ? shortcutHint("toggle-title-bar") : undefined,
      onSelect: () => ui.setSiteTitleBar(ui.siteTitleBar === "docked" ? "undocked" : "docked"),
    },
    { label: "Settings", hint: "⌘,", divider: true, onSelect: () => ui.go({ type: "settings" }) },
  ];
}

export function AppMenuButton() {
  const { name } = useBrand();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return (
    <>
      <IconButton label={`${name} menu`} aria-haspopup="menu" active={Boolean(anchor)} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
        <Ellipsis size={18} strokeWidth={1.8} />
      </IconButton>
      {anchor && <Menu anchor={anchor} items={items()} onClose={() => setAnchor(null)} width={300} />}
    </>
  );
}
