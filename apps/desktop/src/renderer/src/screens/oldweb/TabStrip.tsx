import { Earth, Plus, X } from "lucide-react";
import type { OldWebTab } from "../../../../shared/ipc";
import { bridge } from "@/core/config";
import { useOldWeb } from "./oldweb-store";

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function Favicon({ tab }: { tab: OldWebTab }) {
  if (tab.loading) return <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-[1.5px] border-lavender-card-line border-t-accent" />;
  if (tab.favicon && /^https?:|^data:/.test(tab.favicon)) {
    return <img src={tab.favicon} alt="" className="h-3.5 w-3.5 shrink-0 rounded-[3px]" draggable={false} />;
  }
  return <Earth size={14} className="shrink-0 text-[#a28ab0]" />;
}

export function TabStrip() {
  const { tabs, activeId, draft, setDraft } = useOldWeb();
  if (tabs.length === 0) return null;
  return (
    <div className="flex h-10 shrink-0 items-end gap-1 overflow-x-auto border-b border-[#eae5ed] bg-header px-[18px]" role="tablist" aria-label="Open websites">
      {tabs.map((t) => {
        const active = t.id === activeId && !draft;
        return (
          <div
            key={t.id}
            role="tab"
            aria-selected={active}
            tabIndex={0}
            onClick={() => {
              setDraft(false);
              bridge.oldWeb.activate(t.id);
            }}
            onKeyDown={(e) => e.key === "Enter" && bridge.oldWeb.activate(t.id)}
            onAuxClick={(e) => e.button === 1 && bridge.oldWeb.close(t.id)}
            title={`${t.title}\n${t.url}`}
            className={`group flex h-8 w-[200px] min-w-[120px] shrink items-center gap-2 rounded-t-[8px] border border-b-0 px-2.5 text-[13px] transition-colors ${
              active ? "border-[#e9dff0] bg-surface text-ink" : "border-transparent text-muted hover:bg-black/[0.03] hover:text-ink"
            }`}
          >
            <Favicon tab={t} />
            <span className="min-w-0 flex-1 truncate">{t.title || hostOf(t.url)}</span>
            <button
              type="button"
              aria-label={`Close ${t.title || hostOf(t.url)}`}
              onClick={(e) => {
                e.stopPropagation();
                bridge.oldWeb.close(t.id);
              }}
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-muted hover:bg-black/[0.06] hover:text-ink ${active ? "" : "opacity-0 group-hover:opacity-100"}`}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        aria-label="New tab"
        title="New tab (⌘T)"
        onClick={() => setDraft(true)}
        className={`mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-muted hover:bg-black/[0.05] hover:text-ink ${draft ? "bg-black/[0.05] text-ink" : ""}`}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
