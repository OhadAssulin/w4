// Commands for controls the W4/Dark layout leaves off screen (attach, layouts,
// permissions, workspaces, sidebar). They live in ⌘K in every theme.
import { ProfileIcon } from "@/components/profiles/ProfileIcon";
import { LayoutGrid, MessageCircle, PanelLeft, PanelRight, Paperclip, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { catchUp, summarizeConversation } from "@/core/ai/conversation";
import { useReadMarkers } from "@/core/ai/read-marker";
import { useAi } from "@/core/ai/store";
import { shortcutHint } from "@/core/shortcuts";
import { useRooms } from "@/stores/rooms";
import { currentProfiles, switchProfile } from "@/core/profiles";
import { useComposerBus } from "@/components/conversation/composer-bus";
import { useUi, type Layout } from "@/stores/ui";
import type { PaletteItem } from "./palette-items";


function layoutCommand(id: Layout, label: string, hint: string, icon: React.ReactNode): PaletteItem {
  const run = () => {
    const ui = useUi.getState();
    if (ui.view.type !== "room") return;
    if (id === "chat" || ui.openApp[ui.view.roomId]) ui.setLayout(ui.view.roomId, id);
    else window.dispatchEvent(new CustomEvent("w4:layout", { detail: id }));
  };
  return { id: `layout-${id}`, group: "Conversation", label, hint, icon, run };
}

/** App AI in ⌘K, while it can run: this conversation's summary, and catching up on it. */
function aiCommands(roomId: string): PaletteItem[] {
  const ai = useAi.getState();
  const name = useRooms.getState().rooms[roomId]?.name ?? "this conversation";
  const out: PaletteItem[] = [];
  if (ai.can("summaries")) out.push({ id: "ai-summarize", group: "Conversation", label: "Summarize this conversation", hint: shortcutHint("summarize-conversation"), icon: <Sparkles size={16} />, run: () => summarizeConversation(roomId) });
  if (ai.can("catch-up") && (useReadMarkers.getState().byRoom[roomId]?.newCount ?? 0) > 0) {
    out.push({ id: "ai-catch-up", group: "Conversation", label: `Catch up on ${name}`, icon: <Sparkles size={16} />, run: () => catchUp(roomId) });
  }
  return out;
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
          ...aiCommands(view.roomId),
          {
            id: "permissions",
            group: "Conversation",
            label: ui.permissionsOpen ? "Hide activity and permissions" : "Activity and permissions",
            icon: <ShieldCheck size={16} />,
            run: () => useUi.getState().set({ permissionsOpen: !useUi.getState().permissionsOpen }),
          },
        ]
      : [];
  const profiles = currentProfiles();
  const spaces = profiles
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.id !== ui.workspace)
    .map<PaletteItem>(({ p, i }) => ({
      id: `workspace-${p.id}`,
      group: "Actions",
      label: `Switch to ${p.name}`,
      hint: i < 9 ? `⌃${i + 1}` : undefined,
      icon: <ProfileIcon profile={p} className="w-4 text-center text-[14px] leading-none" />,
      run: () => switchProfile(p.id),
    }));
  spaces.push({ id: "profile-new", group: "Actions", label: "New profile…", icon: <Plus size={16} />, run: () => useUi.getState().set({ modal: { type: "profile" } }) });
  const sidebar: PaletteItem = {
    id: "sidebar",
    group: "Actions",
    label: ui.sidebarMode === "docked" ? "Hide the sidebar (slides out at the left edge)" : "Keep the sidebar open",
    hint: "⌘\\",
    icon: <PanelLeft size={16} />,
    run: () => useUi.getState().setSidebarMode(useUi.getState().sidebarMode === "docked" ? "undocked" : "docked"),
  };
  return { conversation: inRoom, more: [...spaces, sidebar] };
}
