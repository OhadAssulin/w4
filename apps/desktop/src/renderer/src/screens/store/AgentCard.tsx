import type { AgentRecord } from "@w4/events";
import { ArrowRight } from "lucide-react";
import { memo } from "react";
import { TagOutline } from "@/components/common/Badge";
import { AgentTile } from "./AgentTile";
import { CATEGORY_LABEL } from "./agent-actions";

interface Props {
  agent: AgentRecord;
  managed: boolean;
  onOpen: (agent: AgentRecord) => void;
}

export const AgentCard = memo(function AgentCard({ agent, managed, onOpen }: Props) {
  return (
    <article className="flex min-h-[289px] flex-col rounded-[12px] border border-lavender-line bg-surface px-[20px] pt-[20px] pb-[19px]">
      <div className="flex items-start justify-between">
        <AgentTile agent={agent} />
        <TagOutline>Agent</TagOutline>
      </div>
      <h3 className="mt-[21px] truncate text-[20px] leading-[26px] font-semibold tracking-[-0.03em] text-ink">{agent.name}</h3>
      <p className="mt-[11px] line-clamp-3 text-[14px] leading-[21px] text-muted">{agent.tagline}</p>
      <p className="mt-auto pt-3 text-[13px] text-muted">{CATEGORY_LABEL[agent.category]}</p>
      <div className="mt-[14px] flex items-center justify-between border-t border-lavender-line pt-[15px]">
        <span className="text-[14px] font-semibold text-accent-icon">{agent.pricing.label}</span>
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
