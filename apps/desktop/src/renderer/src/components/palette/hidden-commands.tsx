// Commands for controls the W4/Dark layout leaves off screen (attach, layouts,
// permissions, workspaces, sidebar). They live in ⌘K in every theme.
import type { Workspace } from "@w4/events";
import { Briefcase, LayoutGrid, MessageCircle, PanelLeft, PanelRight, Paperclip, ShieldCheck, User, Users } from "lucide-react";
import { useComposerBus } from "@/components/conversation/composer-bus";
import { useUi, type Layout } from "@/stores/ui";
import type { PaletteItem } from "./palette-items";

const WORKSPACES: { id: Workspace; label: string; icon: React.ReactNode }[] = [
  { id: "personal", label: "Personal", icon: <User size={16} /> },
  { id: "work", label: "Work", icon: <Briefcase size={16} /> },
  { id: "community", label: "Community", icon: <Users size={16} /> },
];

function layoutCommand(id: Layout, label: string, hint: string, icon: React.ReactNode): PaletteItem {
  const run = () => {
    const ui = useUi.getState();
    if (ui.view.type !== "room") return;
    if (id === "chat" || ui.openApp[ui.view.roomId]) ui.setLayout(ui.view.roomId, id);
    else window.dispatchEvent(new CustomEvent("w4:layout", { detail: id }));
  };
  return { id: `layout-${id}`, group: "Conversation", label, hint, icon, run };
}

export function hiddenCommands(): { conversation: PaletteItem[]; more: PaletteItem[] } {
  const ui = useUi.getState();
  const view = ui.view;
  const inRoom: PaletteItem[] =
    view.type === "room"
      ? [
          {
            id: "attach",
            group: "Conversation",
            label: "Attach a file",
            icon: <Paperclip size={16} />,
            run: () => useComposerBus.getState().requestAttach(view.roomId),
          },
          layoutCommand("chat", "Chat only", "⌘1", <MessageCircle size={16} />),
          layoutCommand("split", "Split view", "⌘2", <PanelRight size={16} />),
          layoutCommand("app", "App focus", "⌘3", <LayoutGrid size={16} />),
          {
            id: "permissions",
            group: "Conversation",
            label: ui.permissionsOpen ? "Hide activity and permissions" : "Activity and permissions",
            icon: <ShieldCheck size={16} />,
            run: () => useUi.getState().set({ permissionsOpen: !useUi.getState().permissionsOpen }),
          },
        ]
      : [];
  const spaces = WORKSPACES.filter((w) => w.id !== ui.workspace).map<PaletteItem>((w) => ({
    id: `workspace-${w.id}`,
    group: "Actions",
    label: `Switch to ${w.label}`,
    icon: w.icon,
    run: () => useUi.getState().set({ workspace: w.id }),
  }));
  const sidebar: PaletteItem = {
    id: "sidebar",
    group: "Actions",
    label: ui.sidebarCollapsed ? "Show sidebar" : "Hide sidebar",
    hint: "⌘\\",
    icon: <PanelLeft size={16} />,
    run: () => useUi.getState().set({ sidebarCollapsed: !useUi.getState().sidebarCollapsed }),
  };
  return { conversation: inRoom, more: [...spaces, sidebar] };
}
