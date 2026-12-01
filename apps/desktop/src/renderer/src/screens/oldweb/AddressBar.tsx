import { ArrowLeft, ArrowRight, Earth, RotateCw, Share, X } from "lucide-react";
import { forwardRef, useEffect, useState } from "react";
import { bridge } from "@/core/config";
import { useUi } from "@/stores/ui";
import { activeTab, useOldWeb } from "./oldweb-store";

function NavButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[#997fa7] transition-colors hover:bg-lavender-card hover:text-accent disabled:text-[#d3c8db] disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

/** Opens what the user typed: a new tab from the start page, else navigates the active tab. */
export function go(input: string): void {
  const text = input.trim();
  if (!text) return;
  const s = useOldWeb.getState();
  if (s.draft || !activeTab(s)) bridge.oldWeb.open(text);
  else bridge.oldWeb.navigate(text);
}

export const AddressBar = forwardRef<HTMLInputElement>(function AddressBar(_props, ref) {
  const state = useOldWeb();
  const tab = state.draft ? undefined : activeTab(state);
  const [value, setValue] = useState(tab?.url ?? "");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setValue(tab?.url ?? "");
  }, [tab?.url, editing]);

  const share = () => {
    if (tab) useUi.getState().set({ modal: { type: "share-url", url: tab.url, title: tab.title } });
  };

  return (
    <div className="flex h-[58px] shrink-0 items-center gap-1.5 border-b border-[#ddd1e5] bg-surface pr-[26px] pl-[20px]">
      <NavButton label="Back" disabled={!tab?.canGoBack} onClick={() => bridge.oldWeb.command("back")}>
        <ArrowLeft size={17} strokeWidth={1.7} />
      </NavButton>
      <NavButton label="Forward" disabled={!tab?.canGoForward} onClick={() => bridge.oldWeb.command("forward")}>
        <ArrowRight size={17} strokeWidth={1.7} />
      </NavButton>
      <Earth size={18} strokeWidth={1.5} className="mr-1.5 ml-1 shrink-0 text-[#a28ab0]" />
      <form
        className="relative flex min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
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
          className="h-[33px] w-full rounded-[6px] border border-[#e9dff0] bg-[#faf7fc] px-3 text-[13px] text-[#90729f] outline-none placeholder:text-faint focus:border-lavender-card-line focus:bg-surface focus:text-ink focus:shadow-[var(--w4-focus)]"
        />
        {tab?.loading && (
          <span className="absolute right-0 bottom-0 left-0 h-[2px] overflow-hidden rounded-b-[6px]" aria-hidden="true">
            <span className="block h-full w-full animate-pulse bg-accent-bar/50" />
          </span>
        )}
      </form>
      <NavButton label="Go" disabled={!value.trim()} onClick={() => go(value)}>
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
        <Share size={14} /> Share to conversation
      </button>
    </div>
  );
});
