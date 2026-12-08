// Phones: "Passwords for github.com" above the page, with your logins for its
// login form (or a strong password for a sign-up form's new-password field).
// Tap one: Face ID / fingerprint, then W4 fills that frame. The desktop shows a
// dropdown under the field instead (its main process draws it).
import { KeyRound, Settings2, Sparkles, X } from "lucide-react";
import { passwords, usePasswords } from "@/core/passwords";
import { activeTab, useOldWeb } from "./oldweb-store";

const ICONS = { key: KeyRound, spark: Sparkles, gear: Settings2 } as const;

export function FillBar() {
  const tab = useOldWeb((s) => (s.draft ? undefined : activeTab(s)));
  const bar = usePasswords((s) => s.fillBars.find((b) => b.tabId === tab?.id));
  const offer = usePasswords((s) => s.offers.some((o) => o.tabId === tab?.id));
  const pick = passwords?.pickFill;
  // The save offer (SaveBar) comes first: one bar at a time.
  if (!bar || !pick || offer) return null;
  return (
    <div role="toolbar" aria-label={bar.title} className="flex h-[48px] shrink-0 items-center gap-2 border-b border-lavender-line bg-lavender-card pr-1.5 pl-3 text-[13px]">
      <KeyRound size={16} strokeWidth={1.7} className="shrink-0 text-accent-icon" />
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {bar.items.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <button
              key={item.ref}
              type="button"
              onClick={() => pick(bar.tabId, item.ref)}
              aria-label={item.ref === "manage" ? item.label : `${item.label}${item.detail ? `, ${item.detail}` : ""}`}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-lavender-line bg-surface px-3 text-ink ${item.ref === "manage" ? "text-muted" : ""}`}
            >
              {item.ref !== "manage" && <Icon size={13} className="text-accent-icon" />}
              <span className="max-w-[180px] truncate">{item.ref === "manage" ? <Icon size={14} /> : item.label}</span>
            </button>
          );
        })}
      </div>
      <button type="button" aria-label="Not now" onClick={() => pick(bar.tabId, "dismiss")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] text-muted">
        <X size={16} />
      </button>
    </div>
  );
}
