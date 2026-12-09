// The @ menu over the composer: people and agents, the conversation's apps, and
// its agents' abilities, in groups. ↑ ↓ move through all of them.
import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import { NamedIcon } from "@/components/common/Icon";
import { keyOf, labelOf, type AbilityCandidate, type AppCandidate, type AtCandidate, type AtGroups } from "@/core/at-menu";
import { placeLabel } from "@/core/at-menu-sources";
import type { MentionCandidate } from "@/core/mentions";

interface Props {
  groups: AtGroups;
  index: number;
  onPick: (c: AtCandidate) => void;
  onHover: (i: number) => void;
}

const row = (active: boolean) => `flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left ${active ? "bg-lavender-card" : ""}`;

function MemberRow({ c }: { c: MentionCandidate }) {
  return (
    <>
      <Avatar userId={c.userId} name={c.label ?? c.name} size={22} isAgent={c.isAgent} />
      <span className="text-[14px] text-ink">{c.label ?? c.name}</span>
      {c.label && <span className="text-[12px] text-muted">{c.name}</span>}
      {c.isAgent && <AgentBadge small />}
      <span className="ml-auto truncate text-[12px] text-faint">{c.userId.split(":")[0]}</span>
    </>
  );
}

function AppRow({ c }: { c: AppCandidate }) {
  const where = placeLabel(c.place);
  const who = c.agentLeft ? `${c.agentName ?? "Its agent"} left · can't be changed` : [c.agentName ? `by ${c.agentName}` : "", where].filter(Boolean).join(" · ");
  return (
    <>
      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] bg-lavender-card text-accent-icon">
        <NamedIcon name={c.icon} size={13} />
      </span>
      <span className="min-w-0 truncate text-[14px] text-ink">{c.title}</span>
      <span className="ml-auto shrink-0 truncate text-[12px] text-faint">{who}</span>
    </>
  );
}

function AbilityRow({ c }: { c: AbilityCandidate }) {
  return (
    <>
      <Avatar userId={c.agent} name={c.agentLabel ?? c.agentName} size={22} isAgent />
      <span className="shrink-0 text-[14px] text-ink">{labelOf(c)}</span>
      <span className="min-w-0 truncate text-[12px] text-muted">{c.description}</span>
      {c.needsPurchase && c.priceLabel && (
        <span className="ml-auto shrink-0 rounded-full border border-line px-2 text-[11.5px] font-medium text-ink-2" data-at-price title="Picking it shows its price and lets you turn it on">
          {c.priceLabel}
        </span>
      )}
    </>
  );
}

function Section({ title, list, offset, index, onPick, onHover }: { title: string; list: AtCandidate[]; offset: number } & Omit<Props, "groups">) {
  if (!list.length) return null;
  return (
    <div role="group" aria-label={title}>
      <p className="px-2.5 pt-1.5 pb-0.5 text-[11px] font-medium tracking-wide text-faint uppercase">{title}</p>
      {list.map((c, i) => (
        <button
          key={keyOf(c)}
          type="button"
          role="option"
          data-at={c.kind ?? "member"}
          aria-selected={offset + i === index}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(c);
          }}
          onMouseEnter={() => onHover(offset + i)}
          className={row(offset + i === index)}
        >
          {c.kind === "app" ? <AppRow c={c} /> : c.kind === "ability" ? <AbilityRow c={c} /> : <MemberRow c={c} />}
        </button>
      ))}
    </div>
  );
}

export function MentionMenu({ groups, index, onPick, onHover }: Props) {
  const { members, apps, abilities } = groups;
  if (!members.length && !apps.length && !abilities.length) return null;
  const common = { index, onPick, onHover };
  return (
    <div className="animate-pop absolute right-0 bottom-full left-0 mb-2 rounded-[10px] border border-line bg-surface p-1 shadow-[0_14px_36px_-14px_rgba(37,25,52,0.3)]" role="listbox" aria-label="Mention someone, an app or an ability">
      <Section title="People and agents" list={members} offset={0} {...common} />
      <Section title="Apps" list={apps} offset={members.length} {...common} />
      <Section title="Abilities" list={abilities} offset={members.length + apps.length} {...common} />
    </div>
  );
}
