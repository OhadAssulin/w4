import { ArrowUpRight, Earth, Plus, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/common/Avatar";
import { NamedIcon } from "@/components/common/Icon";
import { bridge } from "@/core/config";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { HistoryHit } from "../../../../shared/ipc";
import { launcherItems, type LauncherItem } from "./launcher-items";

export function Launcher() {
  const open = useUi((s) => s.launcherOpen);
  if (!open) return null;
  return createPortal(<LauncherBox />, document.body);
}

function ItemIcon({ item }: { item: LauncherItem }) {
  if (item.favicon) return <img src={item.favicon} alt="" width={18} height={18} className="rounded-[4px]" />;
  if (item.userId) return <Avatar userId={item.userId} name={item.label} url={item.avatarUrl ?? null} size={20} isAgent={item.kind === "agent"} />;
  if (item.roomIcon) return <NamedIcon name={item.roomIcon} size={17} className="text-accent-icon" />;
  if (item.kind === "search") return <Search size={17} />;
  if (item.kind === "ask") return <Sparkles size={17} />;
  if (item.kind === "url") return <ArrowUpRight size={17} />;
  return <Earth size={17} strokeWidth={1.6} />;
}

/** Sites you've visited that match what's typed (fetched from the main process). */
function useHistory(q: string): HistoryHit[] {
  const [hits, setHits] = useState<HistoryHit[]>([]);
  useEffect(() => {
    let live = true;
    void bridge.oldWeb.searchHistory(q).then((h) => live && setHits(h)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [q]);
  return hits;
}

function ResultList({ items, index, onHover, onRun }: { items: LauncherItem[]; index: number; onHover: (i: number) => void; onRun: (i: number) => void }) {
  let lastGroup = "";
  return (
        <div className="scroll-thin max-h-[440px] overflow-y-auto p-1.5" role="listbox" aria-label="Results">
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={`${item.group}:${item.id}`}>
                {header && <p className="px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">{header}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === index}
                  data-kind={item.kind}
                  onMouseMove={() => onHover(i)}
                  onClick={() => onRun(i)}
                  className={`flex h-11 w-full items-center gap-3 rounded-[9px] px-3 text-left ${i === index ? "bg-lavender-card" : ""}`}
                >
                  <span className="flex w-5 shrink-0 justify-center text-muted">
                    <ItemIcon item={item} />
                  </span>
                  <span className="min-w-0 shrink truncate text-[14px] font-medium text-ink">{item.label}</span>
                  {item.sub && <span className="min-w-0 flex-1 truncate text-right text-[12px] text-faint">{item.sub}</span>}
                </button>
              </div>
            );
          })}
        </div>
  );
}

/** The ⌘T box (like Dia): open a person, agent, conversation or website, with inline autocomplete. */
function LauncherBox() {
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  // Deleting turns autocomplete off until the next character is typed.
  const [noComplete, setNoComplete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const tabs = useOldWeb((s) => s.tabs);
  const history = useHistory(q.trim());
  const items = useMemo(() => launcherItems(q, tabs, history), [q, tabs, history]);
  const close = () => useUi.getState().set({ launcherOpen: false });
  useEffect(() => setIndex(0), [q]);

  const top = items[0];
  const typed = q;
  // Complete with the site/name, or the page title when that's what matched ("W4" → "W4 Test Site").
  const completion = [top?.complete, top?.label].find((c) => c && c.toLowerCase().startsWith(typed.toLowerCase()));
  const suffix = !noComplete && typed && index === 0 && completion ? completion.slice(typed.length) : "";

  const run = (i: number) => {
    const item = items[i];
    if (!item) return;
    close();
    item.run();
  };
  const accept = () => {
    if (!suffix) return false;
    setQ(typed + suffix);
    return true;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-scrim/25 pt-[14vh] max-[700px]:pt-[calc(env(safe-area-inset-top)+12px)]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-label="Open" className="animate-pop w-[640px] max-w-[calc(100vw-48px)] overflow-hidden rounded-[16px] border border-line bg-surface shadow-[0_30px_80px_-24px_rgba(37,25,52,0.5)]">
        <div className="relative flex h-[60px] items-center gap-3 border-b border-line-soft px-5">
          <Search size={19} className="shrink-0 text-muted" />
          <div className="relative min-w-0 flex-1">
            {/* The completion, drawn right after the typed text. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-[17px] whitespace-pre">
              <span className="invisible">{typed}</span>
              <span className="text-faint" data-completion={suffix}>
                {suffix}
              </span>
            </div>
            <input
              ref={input}
              autoFocus
              value={q}
              spellCheck={false}
              aria-label="Open a person, agent, conversation or website"
              placeholder="Open a person, agent, conversation or website, or search Google…"
              onChange={(e) => {
                setNoComplete(e.target.value.length < q.length);
                setQ(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setIndex((i) => Math.min(items.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setIndex((i) => Math.max(0, i - 1));
                } else if (e.key === "Tab" || (e.key === "ArrowRight" && e.currentTarget.selectionStart === q.length)) {
                  if (accept()) e.preventDefault();
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  run(index);
                } else if (e.key === "Escape") close();
              }}
              className="relative w-full bg-transparent text-[17px] text-ink outline-none placeholder:text-faint"
            />
          </div>
          <button
            type="button"
            aria-label="New conversation"
            title="New conversation (⌘N)"
            onClick={() => {
              close();
              useUi.getState().set({ modal: { type: "new-conversation" } });
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-lavender-card text-accent hover:bg-lavender-row"
          >
            <Plus size={17} />
          </button>
          <kbd className="shrink-0 rounded-[5px] border border-line px-1.5 font-sans text-[11px] text-faint max-[700px]:hidden">esc</kbd>
        </div>
        <ResultList items={items} index={index} onHover={setIndex} onRun={run} />
        <div className="flex gap-4 border-t border-line-soft px-5 py-2 text-[11px] text-faint max-[700px]:hidden">
          <span>↵ open</span>
          <span>tab complete</span>
          <span>↑↓ choose</span>
          <span className="ml-auto">⌘K for commands</span>
        </div>
      </div>
    </div>
  );
}
