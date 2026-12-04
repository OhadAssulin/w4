import { useState } from "react";
import { Button } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { join, leave } from "@/core/matrix/rooms-admin";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";
import { useDelegationNames } from "./DelegationNotice";

export function InviteView({ room }: { room: RoomSummary }) {
  const [busy, setBusy] = useState<"join" | "decline" | null>(null);
  const toast = useUi((s) => s.toast);
  const delegated = useDelegationNames(room);
  const act = async (kind: "join" | "decline") => {
    setBusy(kind);
    try {
      if (kind === "join") await join(room.roomId);
      else {
        await leave(room.roomId);
        useUi.getState().go({ type: "home" });
      }
    } catch {
      toast(kind === "join" ? "Couldn't join. The invite may have been withdrawn." : "Couldn't decline right now.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="drag flex h-full items-center justify-center bg-bg">
      <div className="no-drag animate-pop w-[400px] rounded-[16px] border border-line bg-surface p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[14px] bg-lavender-tile text-accent-icon">
          <NamedIcon name={room.icon} size={26} />
        </span>
        <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h2>
        {delegated?.mine ? (
          <p className="mt-2 text-[14px] leading-[20px] text-muted">
            <b className="font-medium text-ink-2">{delegated.agent}</b> started this conversation for you{room.delegation?.purpose ? `: ${room.delegation.purpose}` : "."}
          </p>
        ) : delegated ? (
          <p className="mt-2 text-[14px] leading-[20px] text-muted">
            <b className="font-medium text-ink-2">{delegated.agent}</b>, an agent, invited you on behalf of <b className="font-medium text-ink-2">{delegated.owner}</b>
            {room.delegation?.purpose ? `: ${room.delegation.purpose}.` : "."} {delegated.owner} is in the conversation too.
          </p>
        ) : (
          <p className="mt-2 text-[14px] text-muted">{room.inviterName ?? "Someone"} invited you to this conversation.</p>
        )}
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="primary" loading={busy === "join"} disabled={busy !== null} onClick={() => void act("join")}>
            Join conversation
          </Button>
          <Button variant="secondary" loading={busy === "decline"} disabled={busy !== null} onClick={() => void act("decline")}>
            Decline
          </Button>
        </div>
      </div>
    </div>
  );
}
