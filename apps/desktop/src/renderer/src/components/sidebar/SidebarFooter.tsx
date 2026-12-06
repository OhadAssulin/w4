import { useTheme } from "@/core/theme";
import { Avatar } from "@/components/common/Avatar";
import { ProfileSwitcher } from "@/components/profiles/ProfileSwitcher";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useCompact } from "./compact";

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

/** Your profiles (Arc-style) and you. (The Agent Store is up by the logo.) */
export function SidebarFooter() {
  const { modern } = useTheme();
  const compact = useCompact();
  if (compact) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1.5 px-1.5 pb-3">
        <div className="h-px w-8 bg-line" />
        <ProfileSwitcher vertical />
        <MeButton size={28} />
      </div>
    );
  }
  return (
    <div className="shrink-0 px-[13px]">
      <div className="h-px bg-line" />
      <div className={`flex items-center gap-1.5 ${modern ? "h-[64px]" : "h-[58px]"}`}>
        <ProfileSwitcher />
        <MeButton size={modern ? 30 : 26} />
      </div>
    </div>
  );
}
