import { Bell, Code, Keyboard, KeyRound, LogOut, MessagesSquare, Palette, Phone, Settings as SettingsIcon, ShieldCheck, Sparkles, User, UserCog } from "lucide-react";
import type { ReactNode } from "react";
import { config } from "@/core/config";
import { useUi, type SettingsTab } from "@/stores/ui";
import { isPhonePlatform } from "../../../../shared/platform";
import { AccountTab } from "./AccountTab";
import { AiTab } from "./AiTab";
import { AppearanceTab } from "./AppearanceTab";
import { CallsTab } from "./CallsTab";
import { ConversationsTab } from "./ConversationsTab";
import { DeveloperTab } from "./DeveloperTab";
import { NotificationsTab } from "./NotificationsTab";
import { PasswordsTab } from "./PasswordsTab";
import { ScreenHeader } from "./parts";
import { ProfileTab } from "./ProfileTab";
import { SecurityTab } from "./SecurityTab";
import { ShortcutsTab } from "./ShortcutsTab";

const TABS: { id: SettingsTab; label: string; icon: ReactNode }[] = [
  { id: "profile", label: "Profile", icon: <User size={17} strokeWidth={1.6} /> },
  { id: "account", label: "Account", icon: <UserCog size={17} strokeWidth={1.6} /> },
  { id: "security", label: "Security", icon: <ShieldCheck size={17} strokeWidth={1.6} /> },
  { id: "passwords", label: "Passwords", icon: <KeyRound size={17} strokeWidth={1.6} /> },
  { id: "ai", label: "AI", icon: <Sparkles size={17} strokeWidth={1.6} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={17} strokeWidth={1.6} /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard size={17} strokeWidth={1.6} /> },
  { id: "conversations", label: "Conversations", icon: <MessagesSquare size={17} strokeWidth={1.6} /> },
  { id: "notifications", label: "Notifications", icon: <Bell size={17} strokeWidth={1.6} /> },
  { id: "calls", label: "Calls", icon: <Phone size={17} strokeWidth={1.6} /> },
  { id: "developer", label: "Developer", icon: <Code size={17} strokeWidth={1.6} /> },
];

function Body({ tab }: { tab: SettingsTab }) {
  switch (tab) {
    case "account":
      return <AccountTab />;
    case "security":
      return <SecurityTab />;
    case "notifications":
      return <NotificationsTab />;
    case "calls":
      return <CallsTab />;
    case "appearance":
      return <AppearanceTab />;
    case "shortcuts":
      return <ShortcutsTab />;
    case "conversations":
      return <ConversationsTab />;
    case "passwords":
      return <PasswordsTab />;
    case "ai":
      return <AiTab />;
    case "developer":
      return <DeveloperTab />;
    default:
      return <ProfileTab />;
  }
}

export function Settings({ tab = "profile" }: { tab?: SettingsTab }) {
  const go = useUi((s) => s.go);
  const set = useUi((s) => s.set);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      <ScreenHeader icon={<SettingsIcon size={20} strokeWidth={1.6} />} title="Settings" />
      <div className="flex min-h-0 flex-1 max-[700px]:flex-col">
        <nav className="flex w-[220px] shrink-0 flex-col gap-0.5 border-r border-line-soft px-3 py-5 max-[700px]:w-full max-[700px]:flex-row max-[700px]:overflow-x-auto max-[700px]:border-r-0 max-[700px]:border-b max-[700px]:py-2" aria-label="Settings sections">
          {/* Phones have no keyboard shortcuts. */}
          {TABS.filter((t) => t.id !== "shortcuts" || !isPhonePlatform(config.platform)).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => go({ type: "settings", tab: t.id })}
              className={`flex h-10 shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-left text-[14px] transition-colors ${
                tab === t.id ? "bg-lavender-row font-medium text-accent-strong" : "text-ink-2 hover:bg-hover"
              }`}
            >
              <span className={tab === t.id ? "text-accent" : "text-muted"}>{t.icon}</span>
              {t.label}
            </button>
          ))}
          <span className="flex-1 max-[700px]:hidden" />
          <button
            type="button"
            onClick={() => set({ modal: { type: "sign-out" } })}
            className="flex h-10 shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-left text-[14px] text-danger transition-colors hover:bg-danger-soft"
          >
            <LogOut size={17} strokeWidth={1.6} /> Sign out
          </button>
        </nav>
        <div className="scroll-thin min-w-0 flex-1 overflow-y-auto">
          <div key={tab} className="animate-fade-up mx-auto max-w-[720px] px-10 py-9 max-[700px]:px-4 max-[700px]:py-5">
            <Body tab={tab} />
          </div>
        </div>
      </div>
    </div>
  );
}
