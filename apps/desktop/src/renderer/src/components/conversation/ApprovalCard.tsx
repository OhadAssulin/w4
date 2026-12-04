import { Check, ShieldCheck, X } from "lucide-react";
import { memo, useState } from "react";
import { Button } from "@/components/common/Button";
import { formatCents, messageTime } from "@/core/format";
import { respondToApproval } from "@/core/matrix/messages";
import { useReadOnly } from "./read-only";
import type { ApprovalItem } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { ItemHeader } from "./ItemHeader";

const KIND: Record<ApprovalItem["request"]["kind"], string> = {
  mandate: "Spending mandate",
  purchase: "Purchase",
  capability: "New capability",
  share: "Share information",
};

export const ApprovalCard = memo(function ApprovalCard({ roomId, item, showHeader }: { roomId: string; item: ApprovalItem; showHeader: boolean }) {
  const me = useSession((s) => s.userId);
  const [busy, setBusy] = useState<"approve" | "decline" | null>(null);
  const r = item.request;
  const readOnly = useReadOnly();
  const mine = r.approver === me && !readOnly;
  const expired = r.expiresAt !== undefined && r.expiresAt < Date.now() && !item.response;
  const decide = async (decision: "approve" | "decline") => {
    setBusy(decision);
    try {
      await respondToApproval(roomId, r.requestId, decision);
    } catch {
      useUi.getState().toast("Couldn't send your answer. Try again.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className={`pr-[16px] ${showHeader ? "mt-[18px]" : "mt-1.5"}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={item.isMine} ts={item.ts} />}
      <div className="rounded-[10px] border border-line bg-surface px-4 py-4">
        <p className="micro flex items-center gap-1.5 text-[10px] text-accent">
          <ShieldCheck size={13} /> {KIND[r.kind]} · needs approval
        </p>
        <div className="mt-2 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[16px] leading-[22px] font-semibold text-ink">{r.title}</p>
            {r.description && <p className="mt-1 text-[14px] leading-[21px] text-muted">{r.description}</p>}
          </div>
          {r.amount && <p className="shrink-0 text-[19px] font-semibold text-accent-strong">{formatCents(r.amount.amount, r.amount.currency)}</p>}
        </div>
        {r.details.length > 0 && (
          <dl className="mt-3 divide-y divide-line-soft rounded-[8px] border border-line-soft">
            {r.details.map((d) => (
              <div key={d.label} className="flex justify-between gap-4 px-3 py-2 text-[13px]">
                <dt className="text-muted">{d.label}</dt>
                <dd className="text-right text-ink">{d.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-3.5 flex items-center gap-2">
          {item.response ? (
            <p className={`flex items-center gap-1.5 text-[13px] font-medium ${item.response.decision === "approve" ? "text-success" : "text-muted"}`}>
              {item.response.decision === "approve" ? <Check size={15} /> : <X size={15} />}
              {item.response.decision === "approve" ? "Approved" : "Declined"} by {item.response.by === me ? "you" : item.response.byName} ·{" "}
              {messageTime(item.response.ts)}
            </p>
          ) : expired ? (
            <p className="text-[13px] text-muted">This request expired.</p>
          ) : mine ? (
            <>
              <Button variant="primary" size="sm" loading={busy === "approve"} disabled={busy !== null} onClick={() => void decide("approve")}>
                Approve
              </Button>
              <Button variant="secondary" size="sm" loading={busy === "decline"} disabled={busy !== null} onClick={() => void decide("decline")}>
                Decline
              </Button>
              <span className="ml-auto text-[12px] text-faint">Signed by this device</span>
            </>
          ) : (
            <p className="text-[13px] text-muted">Waiting for the budget owner to decide.</p>
          )}
        </div>
      </div>
    </div>
  );
});
