import type { AgentRecord } from "@w4/events";
import { ArrowRight, Check, Images } from "lucide-react";
import { memo } from "react";
import { TagOutline } from "@/components/common/Badge";
import { useContacts } from "@/stores/contacts";
import { AgentTile } from "./AgentTile";
import { CATEGORY_LABEL } from "./agent-actions";
import { PriceTag } from "./PriceTag";

interface Props {
  agent: AgentRecord;
  managed: boolean;
  onOpen: (agent: AgentRecord) => void;
}

export const AgentCard = memo(function AgentCard({ agent, managed, onOpen }: Props) {
  const mine = useContacts((s) => s.overrides[agent.mxid]?.name);
  return (
    <article className="flex min-h-[289px] flex-col rounded-[12px] border border-lavender-line bg-surface px-[20px] pt-[20px] pb-[19px]">
      <div className="flex items-start justify-between">
        <AgentTile agent={agent} />
        {managed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[12px] font-medium text-success">
            <Check size={12} /> Added
          </span>
        ) : (
          <TagOutline>Agent</TagOutline>
        )}
      </div>
      <h3 className="mt-[21px] truncate text-[20px] leading-[26px] font-semibold tracking-[-0.03em] text-ink">
        {agent.name}
        {mine && <span className="ml-1.5 text-[13px] font-normal tracking-normal text-muted">· {mine}</span>}
      </h3>
      <p className="mt-[11px] line-clamp-3 text-[14px] leading-[21px] text-muted">{agent.tagline}</p>
      <p className="mt-auto flex items-center gap-2 pt-3 text-[13px] text-muted">
        {CATEGORY_LABEL[agent.category]}
        {agent.screenshots.length > 0 && (
          <span className="inline-flex items-center gap-1 text-faint" title="Has screenshots">
            <Images size={12} /> {agent.screenshots.length}
          </span>
        )}
      </p>
      <div className="mt-[14px] flex items-center justify-between border-t border-lavender-line pt-[15px]">
        <PriceTag agent={agent} size="sm" />
        <button
          type="button"
          onClick={() => onOpen(agent)}
          aria-label={`${managed ? "Manage" : "Details for"} ${agent.name}`}
          className="flex h-9 items-center gap-2 rounded-[8px] border border-lavender-line bg-surface px-[13px] text-[15px] text-ink-2 transition-colors hover:border-lavender-card-line hover:bg-lavender-card"
        >
          {managed ? "Manage" : "Details"}
          <ArrowRight size={15} strokeWidth={1.8} />
        </button>
      </div>
    </article>
  );
});

export function AgentCardSkeleton() {
  return (
    <div className="flex h-[289px] flex-col rounded-[12px] border border-line-soft bg-surface p-5" aria-hidden="true">
      <div className="skeleton h-9 w-9 rounded-[9px]" />
      <div className="skeleton mt-6 h-5 w-32" />
      <div className="skeleton mt-4 h-3 w-full" />
      <div className="skeleton mt-2 h-3 w-4/5" />
      <div className="mt-auto flex items-center justify-between border-t border-line-soft pt-4">
        <div className="skeleton h-3 w-20" />
        <div className="skeleton h-9 w-24 rounded-[8px]" />
      </div>
    </div>
  );
}
