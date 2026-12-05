import { Check, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import { rank } from "@/core/fuzzy";
import { useAgents } from "@/stores/agents";
import { useSocial } from "@/stores/social";
import { useContacts } from "@/stores/contacts";
import { displayName } from "@/core/contacts";
import { myNameFor } from "@/core/agents";

export interface Candidate {
  userId: string;
  name: string;
  sub: string;
  avatarUrl: string | null;
  isAgent: boolean;
}

export function useCandidates(exclude: string[] = [], filter: "all" | "people" | "agents" = "all"): Candidate[] {
  const friends = useSocial((s) => s.friends);
  const catalog = useAgents((s) => s.catalog);
  const contacts = useContacts((s) => s.overrides);
  return useMemo(() => {
    const people = friends.map<Candidate>((f) => ({
      userId: f.profile.userId,
      name: displayName(f.profile.userId, f.profile.displayName),
      sub: f.profile.handle ? `@${f.profile.handle}` : f.profile.bio,
      avatarUrl: f.profile.avatarUrl,
      isAgent: false,
    }));
    // Your agents by the name you gave them (your Artist "Leo"), with what they are.
    const agents = catalog.map<Candidate>((a) => {
      const name = displayName(a.mxid, myNameFor(a));
      return { userId: a.mxid, name, sub: name === a.name ? a.tagline : `${a.name} · ${a.tagline}`, avatarUrl: null, isAgent: true };
    });
    const all = filter === "people" ? people : filter === "agents" ? agents : [...people, ...agents];
    return all.filter((c) => !exclude.includes(c.userId));
  }, [contacts, friends, catalog, exclude, filter]);
}

interface Props {
  candidates: Candidate[];
  selected: Candidate[];
  onToggle: (c: Candidate) => void;
  emptyText: string;
}

export function ParticipantPicker({ candidates, selected, onToggle, emptyText }: Props) {
  const [q, setQ] = useState("");
  const shown = q ? rank(candidates, q, (c) => `${c.name} ${c.sub}`, 30) : candidates;
  return (
    <div>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-[9px] border border-line px-2.5 py-1.5 focus-within:border-lavender-card-line focus-within:shadow-[var(--w4-focus)]">
        <Search size={15} className="text-muted" />
        {selected.map((c) => (
          <span key={c.userId} className="flex h-7 items-center gap-1.5 rounded-full bg-lavender pr-1.5 pl-1 text-[13px] text-accent-strong">
            <Avatar userId={c.userId} name={c.name} url={c.avatarUrl} size={20} isAgent={c.isAgent} />
            {c.name}
            <button type="button" aria-label={`Remove ${c.name}`} onClick={() => onToggle(c)} className="rounded-full p-0.5 hover:bg-hover">
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={selected.length ? "" : "Search friends and agents"}
          aria-label="Search friends and agents"
          className="min-w-[120px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
        />
      </div>
      <div className="scroll-thin mt-2 max-h-[260px] overflow-y-auto">
        {shown.length === 0 && <p className="px-2 py-4 text-center text-[13px] text-muted">{emptyText}</p>}
        {shown.map((c) => {
          const on = selected.some((s) => s.userId === c.userId);
          return (
            <button
              key={c.userId}
              type="button"
              onClick={() => onToggle(c)}
              className={`flex h-12 w-full items-center gap-3 rounded-[8px] px-2 text-left ${on ? "bg-lavender-card" : "hover:bg-black/[0.03]"}`}
            >
              <Avatar userId={c.userId} name={c.name} url={c.avatarUrl} size={30} isAgent={c.isAgent} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[14px] text-ink">
                  {c.name} {c.isAgent && <AgentBadge small />}
                </span>
                <span className="block truncate text-[12px] text-muted">{c.sub}</span>
              </span>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${on ? "border-accent bg-accent text-white" : "border-line"}`}>
                {on && <Check size={12} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
