// "Save password for github.com?" under the address bar, after you sign in on
// the tab you're looking at (or "Update password?" if it changed). It pushes
// the page down rather than covering it. The password itself stays in the
// main process; this shows the site and the username.
import { KeyRound, X } from "lucide-react";
import { Button } from "@/components/common/Button";
import { offerFor, passwords, usePasswords } from "@/core/passwords";
import type { OfferAnswer } from "../../../../shared/passwords";
import { activeTab, useOldWeb } from "./oldweb-store";
import { usePhone } from "@/hooks/usePhone";

export function SaveBar() {
  const tab = useOldWeb((s) => (s.draft ? undefined : activeTab(s)));
  const offer = usePasswords((s) => offerFor(s.offers, tab?.id));
  const phone = usePhone();
  if (!offer || !passwords) return null;
  const answer = (a: OfferAnswer) => passwords?.answerOffer(offer.id, a);
  const update = offer.kind === "update";
  return (
    <div role="status" aria-label="Save password" className="flex h-[48px] shrink-0 items-center gap-3 border-b border-lavender-line bg-lavender-card pr-[22px] pl-[26px] text-[13px] max-[700px]:pl-3">
      <KeyRound size={16} strokeWidth={1.7} className="shrink-0 text-accent-icon" />
      <span className="min-w-0 flex-1 truncate text-ink">
        {update ? "Update your password for " : offer.generated ? "Save the strong password for " : "Save password for "}
        <b className="font-semibold">{offer.host}</b>?{offer.username && <span className="text-muted"> · {offer.username}</span>}
      </span>
      <Button size="sm" variant="primary" onClick={() => answer("save")}>
        {update ? "Update" : "Save"}
      </Button>
      {!update && (
        <Button size="sm" variant="ghost" onClick={() => answer("never")}>
          {phone ? "Never" : "Never for this site"}
        </Button>
      )}
      <button type="button" aria-label="Not now" title="Not now" onClick={() => answer("dismiss")} className="flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink">
        <X size={16} />
      </button>
    </div>
  );
}
