import type { Invite } from "@w4/events";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { api, ApiError, errorMessage } from "@/core/api";
import { loadSocial } from "@/core/social";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useBrand } from "@/core/brand";

type State = { kind: "loading" } | { kind: "ready"; invite: Invite } | { kind: "invalid"; message: string };

export function InviteLinkModal({ token, onClose }: { token: string; onClose: () => void }) {
  const { name: brand } = useBrand();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const me = useSession((s) => s.userId);
  useEffect(() => {
    let live = true;
    api
      .invitePreview(token)
      .then((invite) => {
        if (!live) return;
        const expired = new Date(invite.expiresAt).getTime() < Date.now();
        setState(expired ? { kind: "invalid", message: "This invite has expired. Ask for a new link." } : { kind: "ready", invite });
      })
      .catch((err) => {
        if (!live) return;
        const notFound = err instanceof ApiError && (err.status === 404 || err.status === 410);
        setState({ kind: "invalid", message: notFound ? "This invite link isn't valid anymore. Ask for a new one." : errorMessage(err) });
      });
    return () => {
      live = false;
    };
  }, [token]);

  const accept = async (invite: Invite) => {
    setBusy(true);
    try {
      await api.redeemInvite(token);
      const toast = useUi.getState().toast;
      toast(`You and ${invite.inviter.displayName} are now friends`, "success");
      if (invite.roomName) setTimeout(() => toast(`They'll add you to “${invite.roomName}” in a moment`), 600);
      await loadSocial();
      onClose();
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
      setBusy(false);
    }
  };

  if (state.kind === "loading") {
    return (
      <Modal title="Invitation" onClose={onClose} width={420}>
        <div className="flex flex-col items-center gap-3 px-6 pb-7">
          <div className="skeleton h-16 w-16 rounded-full" />
          <div className="skeleton h-4 w-40" />
          <div className="skeleton h-3 w-28" />
        </div>
      </Modal>
    );
  }
  if (state.kind === "invalid") {
    return (
      <Modal title="Invite unavailable" onClose={onClose} width={420} footer={<Button onClick={onClose}>Close</Button>}>
        <p className="px-6 pb-5 text-[14px] leading-[21px] text-muted">{state.message}</p>
      </Modal>
    );
  }
  const { invite } = state;
  const own = invite.inviter.userId === me;
  return (
    <Modal
      title="You're invited"
      onClose={onClose}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Not now</Button>
          <Button variant="primary" loading={busy} disabled={own} onClick={() => void accept(invite)}>
            Accept invite
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center px-6 pt-1 pb-6 text-center">
        <Avatar userId={invite.inviter.userId} name={invite.inviter.displayName} url={invite.inviter.avatarUrl} size={64} />
        <p className="mt-4 text-[16px] font-semibold text-ink">{invite.inviter.displayName}</p>
        {invite.inviter.handle && <p className="text-[13px] text-muted">@{invite.inviter.handle}</p>}
        <p className="mt-3 max-w-[300px] text-[14px] leading-[21px] text-muted">
          {own
            ? `This is your own invite link. Share it with someone you'd like to bring to ${brand}.`
            : invite.roomName
              ? `wants to add you as a friend and bring you into “${invite.roomName}”.`
              : `wants to add you as a friend on ${brand}.`}
        </p>
      </div>
    </Modal>
  );
}
