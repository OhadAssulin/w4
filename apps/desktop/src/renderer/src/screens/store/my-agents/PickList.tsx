import { Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

export interface PickItem {
  id: string;
  label: string;
  sub?: string;
  icon: ReactNode;
}

/** A searchable checklist (people, groups, agents) under a "…I choose" option. */
export function PickList({ items, chosen, onChange, empty, label }: { items: PickItem[]; chosen: string[]; onChange: (ids: string[]) => void; empty: string; label: string }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? items.filter((i) => i.label.toLowerCase().includes(needle) || i.sub?.toLowerCase().includes(needle)) : items;
  }, [items, q]);
  if (!items.length) return <p className="ml-9 text-[13px] text-muted">{empty}</p>;
  return (
    <div className="ml-9 rounded-[10px] border border-line">
      {items.length > 6 && (
        <label className="flex h-9 items-center gap-2 border-b border-line-soft px-3">
          <Search size={14} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label}`} aria-label={`Search ${label}`} className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
        </label>
      )}
      <ul className="scroll-thin max-h-[220px] overflow-y-auto py-1" aria-label={label}>
        {shown.map((i) => {
          const on = chosen.includes(i.id);
          return (
            <li key={i.id}>
              <label className="flex h-10 cursor-default items-center gap-2.5 px-3 hover:bg-hover">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onChange(on ? chosen.filter((x) => x !== i.id) : [...chosen, i.id])}
                  className="h-4 w-4 accent-[var(--w4-accent)]"
                />
                {i.icon}
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{i.label}</span>
                {i.sub && <span className="truncate text-[12px] text-muted">{i.sub}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
