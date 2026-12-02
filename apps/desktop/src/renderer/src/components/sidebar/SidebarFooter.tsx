import type { Workspace } from "@w4/events";
import { ArrowUpRight, BriefcaseBusiness, Earth, ShoppingBag, User, Users } from "lucide-react";
import { Avatar } from "@/components/common/Avatar";
import { useSession } from "@/stores/session";
import { newTab, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";

const WORKSPACES: { id: Workspace; label: string; icon: React.ReactNode }[] = [
  { id: "personal", label: "Personal", icon: <User size={19} strokeWidth={1.6} /> },
  { id: "work", label: "Work", icon: <BriefcaseBusiness size={19} strokeWidth={1.6} /> },
  { id: "community", label: "Community", icon: <Users size={19} strokeWidth={1.6} /> },
];

export function SidebarFooter() {
  const view = useUi((s) => s.view);
  const draft = useOldWeb((s) => s.draft || s.activeId === null);
  const workspace = useUi((s) => s.workspace);
  const { go, set } = useUi.getState();
  const userId = useSession((s) => s.userId) ?? "";
  const name = useSession((s) => s.displayName) || "You";
  const avatar = useSession((s) => s.avatarUrl);
  return (
    <div className="shrink-0 px-[13px]">
      <div className="h-px bg-[#e0d9e6]" />
      <div className="pt-[11px] pb-[9px]">
        <button
          type="button"
          onClick={newTab}
          className={`flex items-center gap-[11px] rounded-[8px] py-[5px] pr-[18px] pl-[10px] text-left transition-colors ${
            view.type === "oldweb" && draft ? "bg-lavender-row" : "hover:bg-black/[0.035]"
          }`}
        >
          <Earth size={20} strokeWidth={1.5} className="text-ink-2" />
          <span>
            <span className="block text-[15px] leading-[20px] text-ink-2">Old Web</span>
            <span className="block text-[13px] leading-[18px] text-muted">Open a website</span>
          </span>
          <ArrowUpRight size={14} className="ml-3 text-ink-2" />
        </button>
        <button
          type="button"
          onClick={() => go({ type: "store" })}
          className={`mt-[3px] flex h-[42px] w-full items-center gap-[11px] rounded-[8px] px-[10px] text-left text-[15px] text-ink-2 transition-colors ${
            view.type === "store" ? "bg-lavender-row" : "hover:bg-black/[0.035]"
          }`}
        >
          <ShoppingBag size={19} strokeWidth={1.5} />
          Agent Store
        </button>
      </div>
      <div className="h-px bg-[#e0d9e6]" />
      <div className="flex h-[58px] items-center">
        <div className="flex flex-1 gap-1" role="radiogroup" aria-label="Workspace">
          {WORKSPACES.map((w) => (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={workspace === w.id}
              aria-label={w.label}
              title={w.label}
              onClick={() => set({ workspace: w.id })}
              className={`flex h-[42px] w-[42px] items-center justify-center rounded-[8px] border transition-colors ${
                workspace === w.id ? "border-[#d3c3e3] bg-lavender-row text-ink-2" : "border-transparent text-muted hover:bg-black/[0.04]"
              }`}
            >
              {w.icon}
            </button>
          ))}
        </div>
        <div className="mx-[14px] h-9 w-px bg-[#e0d9e6]" />
        <button
          type="button"
          aria-label="Settings"
          title="Settings"
          onClick={() => go({ type: "settings" })}
          className={`rounded-full p-[3px] transition-shadow ${view.type === "settings" ? "shadow-[0_0_0_2px_var(--w4-lavender-card-line)]" : ""}`}
        >
          <Avatar userId={userId} name={name} url={avatar} size={26} />
        </button>
      </div>
    </div>
  );
}
