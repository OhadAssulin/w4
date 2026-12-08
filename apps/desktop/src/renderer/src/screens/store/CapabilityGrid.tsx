import type { CapabilityManifest } from "@w4/events";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { Modal } from "@/components/common/Modal";
import { Button } from "@/components/common/Button";

function CapabilityCard({ cap, onGive }: { cap: CapabilityManifest; onGive: (c: CapabilityManifest) => void }) {
  return (
    <article className="flex min-h-[230px] flex-col rounded-[12px] border border-lavender-line bg-surface p-5">
      <div className="flex items-start justify-between">
        <span className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-lavender-tile text-accent-icon">
          <NamedIcon name={cap.icon} size={18} />
        </span>
        <span className="inline-flex items-center rounded-[4px] border border-chip-line px-1.5 py-px text-[10px] text-accent-icon">Capability</span>
      </div>
      <h3 className="mt-5 truncate text-[20px] leading-[26px] font-semibold tracking-[-0.03em] text-ink">{cap.name}</h3>
      <p className="mt-2.5 line-clamp-3 text-[14px] leading-[21px] text-muted">{cap.tagline}</p>
      <p className="mt-auto flex items-center gap-1 pt-3 text-[13px] text-muted">
        {cap.publisher.name}
        {cap.publisher.verified && <BadgeCheck size={13} className="text-accent" aria-label="Verified" />}
      </p>
      <div className="mt-3.5 flex items-center justify-between border-t border-lavender-line pt-[15px]">
        <span className="text-[14px] font-semibold text-accent-icon">{cap.pricing.label}</span>
        <button
          type="button"
          onClick={() => onGive(cap)}
          className="flex h-9 items-center rounded-[8px] border border-lavender-line bg-surface px-[13px] text-[14px] text-ink-2 transition-colors hover:border-lavender-card-line hover:bg-lavender-card"
        >
          Give to an agent
        </button>
      </div>
    </article>
  );
}

export function CapabilityGrid({ capabilities, loaded }: { capabilities: CapabilityManifest[]; loaded: boolean }) {
  const [explain, setExplain] = useState<CapabilityManifest | null>(null);
  if (loaded && capabilities.length === 0) {
    return <p className="py-16 text-center text-[14px] text-muted">No capabilities are published yet.</p>;
  }
  return (
    <>
      <div className="grid grid-cols-3 gap-4 max-[1180px]:grid-cols-2 max-[700px]:grid-cols-1">
        {capabilities.map((c) => (
          <CapabilityCard key={c.id} cap={c} onGive={setExplain} />
        ))}
      </div>
      {explain && (
        <Modal
          title={`Give ${explain.name} to an agent`}
          onClose={() => setExplain(null)}
          width={460}
          footer={
            <Button variant="primary" onClick={() => setExplain(null)}>
              Got it
            </Button>
          }
        >
          <div className="space-y-3 px-6 pb-5 text-[14px] leading-[21px] text-muted">
            <p>Capabilities are granted per conversation, so an agent only gets new powers where you allow it.</p>
            <p className="flex gap-2.5 rounded-[10px] border border-lavender-line bg-lavender-card p-3 text-ink-2">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              Open a conversation, tap the shield in its header, and switch on “{explain.name}” for the agent you want.
            </p>
            {explain.suggestedFor.length > 0 && <p>Works best with: {explain.suggestedFor.join(", ")}.</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
