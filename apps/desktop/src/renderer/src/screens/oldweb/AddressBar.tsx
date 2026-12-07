import { ArrowLeft, ArrowRight, Earth, KeyRound, RotateCw, Share, X } from "lucide-react";
import { forwardRef, useEffect, useState } from "react";
import { bridge } from "@/core/config";
import { passwords, usePasswords } from "@/core/passwords";
import { useUi } from "@/stores/ui";
import { activeTab, goTo, useOldWeb } from "./oldweb-store";

function NavButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-accent-icon transition-colors hover:bg-lavender-card hover:text-accent disabled:text-faint disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

export const AddressBar = forwardRef<HTMLInputElement>(function AddressBar(_props, ref) {
  const state = useOldWeb();
  const tab = state.draft ? undefined : activeTab(state);
  const [value, setValue] = useState(tab?.url ?? "");
  const [editing, setEditing] = useState(false);
  // The page has a login form you have logins for: a key, like Chrome's.
  const logins = usePasswords((s) => (tab ? (s.keys[tab.id] ?? 0) : 0));

  useEffect(() => {
    if (!editing) setValue(tab?.url ?? "");
  }, [tab?.url, editing]);

  const share = () => {
    if (tab) useUi.getState().set({ modal: { type: "share-url", url: tab.url, title: tab.title } });
  };

  return (
    <div className="flex h-[58px] shrink-0 items-center gap-1.5 border-b border-lavender-line bg-surface pr-[26px] pl-[20px] max-[700px]:gap-0.5 max-[700px]:pr-2 max-[700px]:pl-2">
      <NavButton label="Back" disabled={!tab?.canGoBack} onClick={() => bridge.oldWeb.command("back")}>
        <ArrowLeft size={17} strokeWidth={1.7} />
      </NavButton>
      <NavButton label="Forward" disabled={!tab?.canGoForward} onClick={() => bridge.oldWeb.command("forward")}>
        <ArrowRight size={17} strokeWidth={1.7} />
      </NavButton>
      <Earth size={18} strokeWidth={1.5} className="mr-1.5 ml-1 shrink-0 text-accent-icon max-[700px]:hidden" />
      <form
        className="relative flex min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          goTo(value);
          setEditing(false);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <input
          ref={ref}
          value={value}
          spellCheck={false}
          aria-label="Address"
          placeholder="Search or type a website address"
          onFocus={(e) => {
            setEditing(true);
            e.target.select();
          }}
          onBlur={() => setEditing(false)}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setValue(tab?.url ?? "");
              e.currentTarget.blur();
            }
          }}
          className="h-[33px] w-full rounded-[6px] border border-lavender-line bg-lavender-card px-3 text-[13px] text-accent-icon outline-none placeholder:text-faint focus:border-lavender-card-line focus:bg-surface focus:text-ink focus:shadow-[var(--w4-focus)]"
        />
        {tab?.loading && (
          <span className="absolute right-0 bottom-0 left-0 h-[2px] overflow-hidden rounded-b-[6px]" aria-hidden="true">
            <span className="block h-full w-full animate-pulse bg-accent-bar/50" />
          </span>
        )}
      </form>
      {tab && logins > 0 && passwords && (
        <button
          type="button"
          aria-label="Passwords for this site"
          title={`Passwords for this site (${logins})`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            passwords?.openKey(tab.id, { x: r.left, y: r.top, width: r.width, height: r.height });
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-accent-icon transition-colors hover:bg-lavender-card hover:text-accent"
        >
          <KeyRound size={16} strokeWidth={1.7} />
        </button>
      )}
      <NavButton label="Go" disabled={!value.trim()} onClick={() => goTo(value)}>
        <ArrowRight size={17} strokeWidth={1.7} />
      </NavButton>
      {tab?.loading ? (
        <NavButton label="Stop" onClick={() => bridge.oldWeb.command("stop")}>
          <X size={17} strokeWidth={1.7} />
        </NavButton>
      ) : (
        <NavButton label="Reload" disabled={!tab} onClick={() => bridge.oldWeb.command("reload")}>
          <RotateCw size={16} strokeWidth={1.7} />
        </NavButton>
      )}
      <button
        type="button"
        disabled={!tab}
        onClick={share}
        className="ml-2 flex h-8 shrink-0 items-center gap-1.5 rounded-[7px] border border-line bg-surface px-2.5 text-[13px] text-ink-2 transition-colors hover:border-lavender-card-line hover:bg-lavender-card disabled:opacity-50"
      >
        <Share size={14} /> <span className="max-[700px]:hidden">Share to conversation</span>
      </button>
    </div>
  );
});
