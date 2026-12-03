import type { Workspace } from "@w4/events";
import { BriefcaseBusiness, ShoppingBag, Store, User, Users } from "lucide-react";
import { useTheme } from "@/core/theme";
import { Avatar } from "@/components/common/Avatar";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

const WORKSPACES: { id: Workspace; label: string; icon: React.ReactNode }[] = [
  { id: "personal", label: "Personal", icon: <User size={19} strokeWidth={1.6} /> },
  { id: "work", label: "Work", icon: <BriefcaseBusiness size={19} strokeWidth={1.6} /> },
  { id: "community", label: "Community", icon: <Users size={19} strokeWidth={1.6} /> },
];

/** W4 / Dark: Agent Store and you. Workspaces switch from ⌘K. */
function QuietFooter() {
  const view = useUi((s) => s.view);
  const { go } = useUi.getState();
  const userId = useSession((s) => s.userId) ?? "";
  const name = useSession((s) => s.displayName) || "You";
  const avatar = useSession((s) => s.avatarUrl);
  return (
    <div className="shrink-0 px-[13px]">
      <div className="h-px bg-line" />
      <div className="flex h-[64px] items-center gap-2">
        <button
          type="button"
          onClick={() => go({ type: "store" })}
          className={`flex h-[42px] flex-1 items-center gap-[11px] rounded-[10px] px-[10px] text-left text-[15px] text-ink-2 transition-colors ${
            view.type === "store" ? "bg-lavender-row" : "hover:bg-hover"
          }`}
        >
          <Store size={19} strokeWidth={1.5} />
          Agent Store
        </button>
        <button
          type="button"
          aria-label="Settings"
          title="Settings"
          onClick={() => go({ type: "settings" })}
          className={`mr-1 rounded-full p-[3px] transition-shadow ${view.type === "settings" ? "shadow-[0_0_0_2px_var(--w4-accent)]" : ""}`}
        >
          <Avatar userId={userId} name={name} url={avatar} size={30} />
        </button>
      </div>
    </div>
  );
}

export function SidebarFooter() {
  const { modern } = useTheme();
  return modern ? <QuietFooter /> : <ClassicFooter />;
}

function ClassicFooter() {
  const view = useUi((s) => s.view);
  const workspace = useUi((s) => s.workspace);
  const { go, set } = useUi.getState();
  const userId = useSession((s) => s.userId) ?? "";
  const name = useSession((s) => s.displayName) || "You";
  const avatar = useSession((s) => s.avatarUrl);
  return (
    <div className="shrink-0 px-[13px]">
      <div className="h-px bg-line" />
      <div className="pt-[11px] pb-[9px]">
        <button
          type="button"
          onClick={() => go({ type: "store" })}
          className={`flex h-[42px] w-full items-center gap-[11px] rounded-[8px] px-[10px] text-left text-[15px] text-ink-2 transition-colors ${
            view.type === "store" ? "bg-lavender-row" : "hover:bg-hover"
          }`}
        >
          <ShoppingBag size={19} strokeWidth={1.5} />
          Agent Store
        </button>
      </div>
      <div className="h-px bg-line" />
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
                workspace === w.id ? "border-lavender-card-line bg-lavender-row text-ink-2" : "border-transparent text-muted hover:bg-hover"
              }`}
            >
              {w.icon}
            </button>
          ))}
        </div>
        <div className="mx-[14px] h-9 w-px bg-line" />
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
