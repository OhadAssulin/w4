import type { AgentScope } from "@w4/events";
import { useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Segmented, Toggle } from "@/components/common/Fields";
import { NamedIcon } from "@/components/common/Icon";
import { agentRecord, isFirstPartyAgent } from "@/core/identity";
import { removeMember, setAgentCapabilities, setAgentMode } from "@/core/matrix/rooms-admin";
import type { MemberSummary, RoomTimeline } from "@/core/types";
import { ownerOf } from "@/core/ownership";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useBrand } from "@/core/brand";

export const SCOPE_TEXT: Record<AgentScope, string> = {
  read_conversation: "Read this conversation",
  post_messages: "Send messages",
  post_apps: "Share interactive apps",
  request_approvals: "Ask you to approve purchases or access",
  spend: "Spend within a budget you approve",
};

interface Props {
  roomId: string;
  agent: MemberSummary;
  timeline: RoomTimeline;
  direct: boolean;
}

/** A first-party agent's byline: the brand runs it. */
function RunByBrand() {
  return <>Run by {useBrand().name}</>;
}

export function AgentControls({ roomId, agent, timeline, direct }: Props) {
  const record = agentRecord(agent.userId);
  const capabilities = useAgents((s) => s.capabilities);
  const granted = timeline.agentCapabilities[agent.userId] ?? [];
  const mode = timeline.agentModes[agent.userId] ?? (direct ? "direct" : (record?.defaultMode ?? "mention"));
  const [busy, setBusy] = useState(false);
  const toast = useUi((s) => s.toast);
  const room = useRooms((st) => st.rooms[roomId]);
  const me = useSession((st) => st.userId);
  const owner = room ? ownerOf(room, agent.userId, me) : null;
  const ownerName = owner === me ? "you" : owner ? (room?.members.find((m) => m.userId === owner)?.name ?? "its owner") : null;
  const relevant = capabilities.filter((c) => c.suggestedFor.length === 0 || (record && c.suggestedFor.includes(record.id)) || granted.includes(c.id));
  const run = async (p: Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await p;
      if (ok) toast(ok);
    } catch {
      toast("Only people with permission can change this.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-[12px] border border-line bg-surface p-3.5">
      <div className="flex items-center gap-2.5">
        <Avatar userId={agent.userId} name={agent.name} url={agent.avatarUrl} size={30} isAgent />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-ink">{agent.name}</p>
          <p className="text-[12px] text-muted">
            {record ? `${record.name} · ` : ""}
            {ownerName ? (owner === me ? "Yours" : `${ownerName}'s`) : isFirstPartyAgent(agent.userId) ? <RunByBrand /> : `By ${record?.publisher.name ?? "an independent developer"}`}
          </p>
        </div>
        {agent.membership === "invite" && <span className="text-[12px] text-faint">Joining…</span>}
      </div>
      {!direct && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[13px] text-ink-2">Participation</span>
          <Segmented
            value={mode === "active" ? "active" : mode === "owner" && ownerName ? "owner" : "mention"}
            onChange={(m) =>
              void run(
                setAgentMode(roomId, agent.userId, m),
                m === "active" ? `${agent.name} will follow along` : m === "owner" ? `${agent.name} reads and answers only ${ownerName}` : `${agent.name} replies when mentioned`,
              )
            }
            options={[
              { value: "mention", label: "When mentioned" },
              { value: "active", label: "Follows along" },
              // Only its owner: it reads and answers just them.
              ...(ownerName ? [{ value: "owner" as const, label: `Only ${ownerName}` }] : []),
            ]}
          />
        </div>
      )}
      <p className="mt-3 text-[12px] font-medium text-muted">It can</p>
      <ul className="mt-1 space-y-0.5 text-[13px] text-ink-2">
        {(record?.scopes ?? ["read_conversation", "post_messages", "post_apps"]).map((s) => (
          <li key={s}>· {SCOPE_TEXT[s]}</li>
        ))}
      </ul>
      {relevant.length > 0 && (
        <>
          <p className="mt-3 text-[12px] font-medium text-muted">Capabilities in this conversation</p>
          <div className="mt-1.5 space-y-1.5">
            {relevant.map((c) => {
              const on = granted.includes(c.id);
              return (
                <div key={c.id} className="flex items-center gap-2.5">
                  <NamedIcon name={c.icon} size={15} className="text-accent-icon" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-ink">{c.name}</span>
                    <span className="block truncate text-[11px] text-muted">{c.tagline}</span>
                  </span>
                  <Toggle
                    label={`Give ${agent.name} ${c.name}`}
                    checked={on}
                    disabled={busy}
                    onChange={(v) =>
                      void run(setAgentCapabilities(roomId, agent.userId, v ? [...granted, c.id] : granted.filter((id) => id !== c.id)))
                    }
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
      {!direct && (
        <button
          type="button"
          onClick={() => confirm(`Remove ${agent.name} from this conversation?`) && void run(removeMember(roomId, agent.userId), `${agent.name} was removed`)}
          className="mt-3 text-[12px] text-danger hover:underline"
        >
          Remove from conversation
        </button>
      )}
    </div>
  );
}
