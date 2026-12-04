import { ShoppingBag, Store } from "lucide-react";
import { useTheme } from "@/core/theme";
import { Avatar } from "@/components/common/Avatar";
import { ProfileSwitcher } from "@/components/profiles/ProfileSwitcher";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

/** The Agent Store, as an icon (its name is in the tooltip). */
function StoreButton({ modern }: { modern: boolean }) {
  const active = useUi((s) => s.view.type === "store");
  const Icon = modern ? Store : ShoppingBag;
  return (
    <button
      type="button"
      aria-label="Agent Store"
      title="Agent Store"
      aria-current={active ? "page" : undefined}
      onClick={() => useUi.getState().go({ type: "store" })}
      className={`flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      <Icon size={20} strokeWidth={1.5} />
    </button>
  );
}

function MeButton({ size }: { size: number }) {
  const settings = useUi((s) => s.view.type === "settings");
  const userId = useSession((s) => s.userId) ?? "";
  const name = useSession((s) => s.displayName) || "You";
  const avatar = useSession((s) => s.avatarUrl);
  return (
    <button
      type="button"
      aria-label="Settings"
      title="Settings"
      onClick={() => useUi.getState().go({ type: "settings" })}
      className={`shrink-0 rounded-full p-[3px] transition-shadow ${settings ? "shadow-[0_0_0_2px_var(--w4-accent)]" : ""}`}
    >
      <Avatar userId={userId} name={name} url={avatar} size={size} />
    </button>
  );
}

/** The Agent Store, your profiles (Arc-style) and you. */
export function SidebarFooter() {
  const { modern } = useTheme();
  return (
    <div className="shrink-0 px-[13px]">
      <div className="h-px bg-line" />
      <div className={`flex items-center gap-1.5 ${modern ? "h-[64px]" : "h-[58px]"}`}>
        <StoreButton modern={modern} />
        <span className="mx-0.5 h-7 w-px shrink-0 bg-line" />
        <ProfileSwitcher />
        <MeButton size={modern ? 30 : 26} />
      </div>
    </div>
  );
}
