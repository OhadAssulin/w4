import { ArrowRight, Check, RefreshCw } from "lucide-react";
import { useState } from "react";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { AgentBadge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { api } from "@/core/api";
import { scoutMxid } from "@/core/config";
import { agentRecord } from "@/core/identity";
import { ensureDm } from "@/core/matrix/rooms-admin";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { Accent, PreviewStage, StepHeading } from "./OnboardingFrame";

const POINTS = [
  "Compares options and checks sources for you",
  "Turns decisions into shortlists and apps you use together",
  "Only reads conversations you invite it to",
];

export function ScoutPreview() {
  const rec = agentRecord(scoutMxid(useSession.getState().userId ?? ""));
  return (
    <PreviewStage>
      <div className="flex h-6 items-center gap-2">
        <AgentAvatar size={24} color={rec?.color} emoji={rec?.avatar} />
        <span className="text-[13px] font-semibold text-ink-2">Scout</span>
        <AgentBadge />
        <span className="flex-1" />
        <span className="text-[13px] text-muted">Now</span>
      </div>
      <div className="mt-[7px] rounded-[10px] border border-line bg-surface px-[15px] py-[10px] text-[16px] leading-[25px] text-ink">
        Hi! I'm Scout. Tell me what you're deciding — I'll compare the options and make us a little app to explore them together.
      </div>
      <p className="mt-5 text-[13px] leading-[20px] text-muted">
        Scout is run by Web4, so Web4 can read your conversation with Scout. Conversations without our agents stay end-to-end private.
      </p>
    </PreviewStage>
  );
}

async function createScoutRoom(userId: string): Promise<string> {
  const known = useSession.getState().me?.personalAgentRoomId;
  const roomId = known && useRooms.getState().rooms[known] ? known : (await ensureDm(scoutMxid(userId))).roomId;
  await sidebarActions.pin(roomId).catch(() => undefined);
  await api.onboarded(roomId).catch(() => undefined);
  return roomId;
}

export function StepScout({ onDone, onSkip }: { onDone: (roomId: string) => void; onSkip: () => void }) {
  const userId = useSession((s) => s.userId) ?? "";
  const rec = agentRecord(scoutMxid(userId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await createScoutRoom(userId));
    } catch {
      setError("Scout couldn't join right now. Check your connection and try again.");
      setBusy(false);
    }
  };
  return (
    <div>
      <StepHeading lead="Your personal agent lives in its own conversation — and you can invite it into any other one.">
        Meet Scout, your <Accent>personal agent.</Accent>
      </StepHeading>
      <div className="mt-8 flex gap-4 rounded-[14px] border border-line bg-surface p-5">
        <AgentAvatar size={64} rounded="lg" color={rec?.color} emoji={rec?.avatar} />
        <ul className="space-y-2.5 pt-1">
          {POINTS.map((p) => (
            <li key={p} className="flex items-start gap-2.5 text-[14px] leading-[20px] text-ink-2">
              <Check size={15} className="mt-0.5 shrink-0 text-accent" />
              {p}
            </li>
          ))}
        </ul>
      </div>
      {error && (
        <p className="mt-4 flex items-center gap-3 text-[13px] text-danger">
          {error}
          <button type="button" onClick={onSkip} className="text-muted underline hover:text-ink">
            Skip for now
          </button>
        </p>
      )}
      <Button
        variant="cta"
        size="lg"
        className="mt-7 min-w-[208px] justify-between"
        loading={busy}
        trailing={error ? <RefreshCw size={16} /> : <ArrowRight size={17} />}
        onClick={() => void start()}
      >
        {busy ? "Inviting Scout…" : error ? "Try again" : "Say hi to Scout"}
      </Button>
    </div>
  );
}
