import { ChevronLeft, Info, Lock, UserPlus, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Avatar } from "@/components/common/Avatar";
import { IconButton } from "@/components/common/Button";
import { BudgetMeter } from "@/components/conversation/BudgetMeter";
import { isFirstPartyAgent } from "@/core/identity";
import { isOneToOne } from "@/core/room-model";
import { activeMandates } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { usePhone } from "@/hooks/usePhone";
import { AgentControls } from "./AgentControls";
import { RoomSettings } from "./RoomSettings";
import { useBrand } from "@/core/brand";

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-ink-2">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TrustNotice({ room }: { room: RoomSummary }) {
  const { name: brand } = useBrand();
  const firstParty = room.members.filter((m) => m.isAgent && isFirstPartyAgent(m.userId));
  if (firstParty.length > 0) {
    const names = firstParty.map((m) => m.name).join(" and ");
    return (
      <div className="flex gap-2.5 rounded-[10px] border border-warn-line bg-warn-soft px-3.5 py-3 text-[13px] leading-[19px] text-warn-ink">
        <Info size={16} className="mt-px shrink-0" />
        <p>
          {names} {firstParty.length > 1 ? "are" : "is"} run by {brand}, so {brand} can read this conversation. Remove{" "}
          {firstParty.length > 1 ? "them" : "it"} to make it readable only by people here.
        </p>
      </div>
    );
  }
  return (
    <div className="flex gap-2.5 rounded-[10px] border border-success-line bg-success-soft px-3.5 py-3 text-[13px] leading-[19px] text-success">
      <Lock size={15} className="mt-px shrink-0" />
      <p>End-to-end encrypted. Only participants can read it.</p>
    </div>
  );
}

export function PermissionsPanel({ room, timeline }: { room: RoomSummary; timeline: RoomTimeline }) {
  const set = useUi((s) => s.set);
  const me = useSession(useShallow((s) => ({ id: s.userId ?? "", name: s.displayName, avatar: s.avatarUrl })));
  const people = room.members.filter((m) => !m.isAgent);
  const agents = room.members.filter((m) => m.isAgent);
  const mandates = activeMandates(timeline.mandates);
  const direct = isOneToOne(room.kind);
  // On a phone it takes the screen (like a thread), with a back arrow to the conversation.
  const phone = usePhone();
  const close = () => set({ permissionsOpen: false });
  return (
    <aside
      className={`flex flex-col bg-surface ${
        phone ? "absolute inset-0 z-20" : "animate-fade-up absolute inset-y-0 right-0 z-20 w-[380px] border-l border-line shadow-[-18px_0_40px_-30px_rgba(37,25,52,0.35)]"
      }`}
      aria-label="Activity permissions and details"
    >
      <div className={`flex h-12 shrink-0 items-center border-b border-line-soft pr-3 ${phone ? "pl-3" : "pl-5"}`}>
        {phone && (
          <button type="button" aria-label="Back to the conversation" onClick={close} className="-ml-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-[8px] text-accent">
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
        )}
        <h2 className="flex-1 text-[15px] font-semibold text-ink">Permissions & details</h2>
        {!phone && (
          <IconButton label="Close" onClick={close}>
            <X size={17} />
          </IconButton>
        )}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-8">
        <TrustNotice room={room} />
        <Section
          title={`Who's here · ${people.length + 1}`}
          action={
            <button type="button" onClick={() => set({ modal: { type: "invite", roomId: room.roomId, tab: "people" } })} className="flex items-center gap-1 text-[12px] font-medium text-accent-link hover:underline">
              <UserPlus size={13} /> Invite
            </button>
          }
        >
          <div className="space-y-1">
            {[{ userId: me.id, name: `${me.name || "You"} (you)`, avatarUrl: me.avatar, membership: "join" }, ...people].map((p) => (
              <div key={p.userId} className="flex h-9 items-center gap-2.5">
                <Avatar userId={p.userId} name={p.name} url={p.avatarUrl} size={24} />
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{p.name}</span>
                {p.membership === "invite" && <span className="text-[12px] text-faint">Invited</span>}
              </div>
            ))}
          </div>
        </Section>
        <Section
          title={`Agents · ${agents.length}`}
          action={
            <button type="button" onClick={() => set({ modal: { type: "invite", roomId: room.roomId, tab: "agents" } })} className="text-[12px] font-medium text-accent-link hover:underline">
              Add an agent
            </button>
          }
        >
          {agents.length === 0 ? (
            <p className="text-[13px] text-muted">No agents here. Add one to compare options, plan, or build an app together.</p>
          ) : (
            <div className="space-y-2.5">
              {agents.map((a) => (
                <AgentControls key={a.userId} roomId={room.roomId} agent={a} timeline={timeline} direct={direct} />
              ))}
            </div>
          )}
        </Section>
        {mandates.length > 0 && (
          <Section title="Budgets & mandates">
            <div className="space-y-2.5">
              {mandates.map((m) => (
                <div key={m.mandateId}>
                  <BudgetMeter mandate={m} spends={timeline.spends} compact />
                  {m.rules.length > 0 && <p className="mt-1.5 text-[12px] text-muted">{m.rules.join(" · ")}</p>}
                  <p className="mt-1 text-[12px] text-faint">Simulated — payments arrive soon</p>
                </div>
              ))}
            </div>
          </Section>
        )}
        <RoomSettings room={room} />
      </div>
    </aside>
  );
}
