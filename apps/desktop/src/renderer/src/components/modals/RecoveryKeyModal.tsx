import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { RecoveryKeyDisplay } from "@/components/security/RecoveryKeyDisplay";
import { errorMessage } from "@/core/api";
import { bootstrapEncryption, resetRecoveryKey } from "@/core/matrix/crypto";
import { refreshCrypto } from "@/core/session";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useBrand } from "@/core/brand";

export function RecoveryKeyModal({ onClose }: { onClose: () => void }) {
  const { name } = useBrand();
  const crypto = useSession((s) => s.crypto);
  const replacing = Boolean(crypto?.hasRecovery);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const k = crypto?.accountHasCrossSigning ? await resetRecoveryKey() : await bootstrapEncryption();
      setKey(k);
      void refreshCrypto();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (key) {
    return (
      <Modal
        title="Your new recovery key"
        subtitle="Save it somewhere safe. Your previous key no longer works."
        onClose={() => saved && onClose()}
        width={520}
        footer={
          <Button
            variant="primary"
            disabled={!saved}
            onClick={() => {
              useUi.getState().toast("Recovery key updated", "success");
              onClose();
            }}
          >
            Done
          </Button>
        }
      >
        <div className="px-6 pb-5">
          <RecoveryKeyDisplay recoveryKey={key} saved={saved} onSavedChange={setSaved} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal
      title={replacing ? "Replace your recovery key" : "Set up a recovery key"}
      subtitle={
        replacing
          ? `${name} never stores your recovery key, so it can't be shown again. You can create a new one — the old key stops working.`
          : `A recovery key unlocks your encrypted messages on a new device. ${name} can't recover it for you.`
      }
      onClose={onClose}
      width={480}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void create()}>
            {replacing ? "Create a new recovery key" : "Create recovery key"}
          </Button>
        </>
      }
    >
      {error ? <p className="mx-6 mb-5 rounded-[8px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p> : <div className="h-2" />}
    </Modal>
  );
}
