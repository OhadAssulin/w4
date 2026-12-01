import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useUi } from "@/stores/ui";
import { paletteItems } from "./palette-items";

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  if (!open) return null;
  return createPortal(<Palette />, document.body);
}

function Palette() {
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => useUi.getState().set({ paletteOpen: false });
  const items = useMemo(() => paletteItems(q.trim()), [q]);
  useEffect(() => setIndex(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const run = (i: number) => {
    const item = items[i];
    if (!item) return;
    close();
    item.run();
  };
  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#1d1726]/20 pt-[13vh]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-label="Search, ask, open" className="animate-pop w-[600px] max-w-[calc(100vw-48px)] overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_28px_70px_-24px_rgba(37,25,52,0.45)]">
        <div className="flex h-14 items-center gap-3 border-b border-line-soft px-4">
          <Search size={18} className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search conversations, people, agents — or type a URL"
            aria-label="Search, ask, open"
            className="flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-faint"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(index);
              } else if (e.key === "Escape") close();
            }}
          />
          <kbd className="rounded-[5px] border border-line px-1.5 font-sans text-[11px] text-faint">esc</kbd>
        </div>
        <div ref={listRef} className="scroll-thin max-h-[420px] overflow-y-auto p-1.5" role="listbox">
          {items.length === 0 && <p className="px-3 py-6 text-center text-[14px] text-muted">Nothing found.</p>}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {header && <p className="px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">{header}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === index}
                  data-index={i}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(i)}
                  className={`flex h-10 w-full items-center gap-3 rounded-[8px] px-3 text-left ${i === index ? "bg-lavender-card" : ""}`}
                >
                  <span className="flex w-5 shrink-0 justify-center text-muted">{item.icon}</span>
                  <span className="shrink-0 text-[14px] text-ink">{item.label}</span>
                  {item.hint && <span className="min-w-0 flex-1 truncate text-right text-[12px] text-faint">{item.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
