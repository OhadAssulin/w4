import { PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { IconButton } from "@/components/common/Button";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";
import { useTheme } from "@/core/theme";
import { StoreButton } from "./StoreButton";
import { PeopleButton } from "./PeopleButton";
import { AppMenuButton } from "./AppMenuButton";
import { bridge } from "@/core/config";
import { useCompact } from "./compact";
import { TabsButton } from "@/components/switcher/TabsButton";

/** Docked: hide it (it slides out when you move to the left edge). Undocked: keep it open. */
function DockButton({ floating }: { floating: boolean }) {
  const setMode = useUi((s) => s.setSidebarMode);
  return floating ? (
    <IconButton label={"Keep the sidebar open (⌘\\)"} onClick={() => setMode("docked")}>
      <PanelLeftOpen size={18} strokeWidth={1.6} />
    </IconButton>
  ) : (
    <IconButton label={"Hide the sidebar: it slides out at the left edge (⌘\\)"} onClick={() => setMode("undocked")}>
      <PanelLeftClose size={18} strokeWidth={1.6} />
    </IconButton>
  );
}

/** Narrow: the logo, the Agent Store and People, docking, search and a new conversation, one above the other. */
function CompactHeader({ floating }: { floating: boolean }) {
  const set = useUi((s) => s.set);
  const { modern } = useTheme();
  return (
    <div className={`drag flex shrink-0 flex-col items-center gap-1 px-2 ${modern ? "pt-[40px]" : "pt-[34px]"}`}>
      <Logo size={22} />
      <AppMenuButton />
      <StoreButton modern={modern} />
      <PeopleButton />
      {/* The search field, as its icon: */}
      <IconButton label="Search… (⌘K)" onClick={() => set({ paletteOpen: true })}>
        <Search size={18} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="New conversation (⌘N)" onClick={() => set({ modal: { type: "new-conversation" } })}>
        <Plus size={18} strokeWidth={1.7} />
      </IconButton>
      <DockButton floating={floating} />
      <div className="mt-1 h-px w-8 bg-line" />
    </div>
  );
}

export function SidebarHeader({ floating = false }: { floating?: boolean }) {
  const set = useUi((s) => s.set);
  const phone = usePhone();
  const { modern } = useTheme();
  const compact = useCompact();
  if (compact) return <CompactHeader floating={floating} />;
  // On a Mac, just right of the window's buttons (they sit at x 20 in the window; the undocked sidebar is inset by 8).
  const mac = bridge.config.platform === "darwin";
  return (
    <div className={`drag relative shrink-0 px-[13px] ${phone ? "pt-3" : modern ? "pt-[40px]" : "pt-[34px]"}`}>
      {!phone && (
        <div className="absolute top-[8px]" style={{ left: mac ? (floating ? 70 : 78) : 12 }}>
          <AppMenuButton />
        </div>
      )}
      <div className={`flex items-center justify-between pr-[7px] pl-[7px] ${modern ? "h-11" : "h-9"}`}>
        {/* The Agent Store, next to the logo. */}
        <div className="flex items-center gap-1.5">
          <Logo size={modern ? 30 : 28} />
          <StoreButton modern={modern} />
          <PeopleButton />
        </div>
        {/* A phone: every open tab, as cards (the tab switcher). */}
        {phone && !modern && <TabsButton />}
        {modern && phone && (
          <div className="flex items-center gap-1.5">
            <TabsButton />
            <button
              type="button"
              aria-label="New conversation"
              onClick={() => set({ modal: { type: "new-conversation" } })}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-cta text-surface shadow-[0_4px_12px_-6px_rgba(18,26,36,0.5)] active:scale-95"
            >
              <Plus size={22} strokeWidth={2} />
            </button>
          </div>
        )}
        {!phone && <DockButton floating={floating} />}
      </div>
      <button
        type="button"
        // No ⌘ keys on a phone: the field opens the "open anything" box.
        onClick={() => set(phone ? { launcherOpen: true } : { paletteOpen: true })}
        className="mt-[13px] flex h-[44px] w-full items-center gap-2.5 rounded-[10px] border border-line bg-surface px-3 text-left transition-colors hover:border-lavender-card-line"
      >
        <Search size={17} strokeWidth={1.7} className="text-ink-2" />
        <span className="flex-1 text-[15px] text-ink-2">Search…</span>
        {!phone && <kbd className="font-sans text-[12px] text-muted">⌘K</kbd>}
      </button>
      {!modern && <button
        type="button"
        onClick={() => set({ modal: { type: "new-conversation" } })}
        className="mt-[9px] flex h-10 w-full items-center gap-[11px] rounded-[8px] px-[11px] text-[15px] text-ink-2 transition-colors hover:bg-hover"
      >
        <Plus size={18} strokeWidth={1.6} />
        New conversation
      </button>}
      {modern && <div className="h-2" />}
    </div>
  );
}
