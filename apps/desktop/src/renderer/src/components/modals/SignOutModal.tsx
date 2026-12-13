import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { signOut } from "@/core/session";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useBrand } from "@/core/brand";

export function SignOutModal({ onClose }: { onClose: () => void }) {
  const { name } = useBrand();
  const [busy, setBusy] = useState(false);
  const hasRecovery = useSession((s) => Boolean(s.crypto?.hasRecovery));
  const run = async () => {
    setBusy(true);
    try {
      await signOut();
    } catch {
      useUi.getState().toast("Couldn't sign out cleanly. Try again.", "error");
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Sign out of ${name}?`}
      subtitle="This removes your conversations and encryption keys from this device."
      onClose={onClose}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void run()}>
            Sign out
          </Button>
        </>
      }
    >
      <div className="mx-6 mb-5 flex gap-3 rounded-[10px] bg-lavender-card px-4 py-3.5">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-accent-icon" />
        <p className="text-[13px] leading-[20px] text-ink-2">
          {hasRecovery
            ? "To read your encrypted history when you sign back in, you'll need your recovery key or another signed-in device. Make sure you saved it."
            : "You haven't set up a recovery key. Without it or another signed-in device, your encrypted history can't be restored after signing out."}
          {!hasRecovery && (
            <button
              type="button"
              className="mt-1.5 block font-medium text-accent-link underline"
              onClick={() => useUi.getState().set({ modal: { type: "recovery-key" } })}
            >
              Set up a recovery key first
            </button>
          )}
        </p>
      </div>
    </Modal>
  );
}
