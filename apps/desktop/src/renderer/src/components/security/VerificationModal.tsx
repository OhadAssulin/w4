// Drives any device verification in progress (incoming or started by me).
import { CircleCheck, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, Spinner } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { clearVerification, currentVerification } from "@/core/matrix/incoming-verification";
import { useSession } from "@/stores/session";
import { useBrand } from "@/core/brand";

const close = () => useSession.getState().set({ verification: { step: "idle" } });

function EmojiGrid({ emoji }: { emoji: [string, string][] }) {
  return (
    <div className="grid grid-cols-4 gap-2 px-6 pb-2 sm:grid-cols-7">
      {emoji.map(([e, name], i) => (
        <div key={`${name}-${i}`} className="flex flex-col items-center gap-1.5 rounded-[10px] bg-lavender-card py-3">
          <span className="text-[30px] leading-none" aria-hidden="true">
            {e}
          </span>
          <span className="text-[11px] text-muted">{name}</span>
        </div>
      ))}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 pt-2 pb-7 text-center">
      <Spinner size={22} className="text-accent" />
      <p className="max-w-[320px] text-[14px] leading-[21px] text-muted">{text}</p>
    </div>
  );
}

export function VerificationModal() {
  const { name } = useBrand();
  const view = useSession((s) => s.verification);
  const [busy, setBusy] = useState(false);
  if (view.step === "idle") return null;
  const flow = currentVerification();
  const cancel = () => {
    clearVerification();
    setBusy(false);
  };

  if (view.step === "incoming") {
    return (
      <Modal
        title="Verify a new sign-in?"
        subtitle={
          view.self
            ? "Another device just signed in to your account. Verify it to share your encrypted messages with it. If this wasn't you, decline."
            : `${view.otherName} wants to verify with you, so you can trust each other's devices.`
        }
        onClose={cancel}
        width={460}
        footer={
          <>
            <Button onClick={cancel}>Decline</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => {
                setBusy(true);
                void flow?.accept().finally(() => setBusy(false));
              }}
            >
              Verify
            </Button>
          </>
        }
      >
        <div className="flex justify-center pb-4 text-accent-icon">
          <ShieldCheck size={36} strokeWidth={1.4} />
        </div>
      </Modal>
    );
  }
  if (view.step === "waiting") {
    return (
      <Modal title="Verify this device" onClose={cancel} width={440} footer={<Button onClick={cancel}>Cancel</Button>}>
        <Waiting text={view.self ? `Open ${name} on your other device to continue.` : "Waiting for the other person to accept…"} />
      </Modal>
    );
  }
  if (view.step === "emoji") {
    return (
      <Modal
        title="Compare these emoji"
        subtitle="Make sure the same emoji appear in the same order on the other device."
        onClose={cancel}
        width={620}
        footer={
          <>
            <Button onClick={() => flow?.mismatch()}>They don't match</Button>
            <Button variant="primary" onClick={() => void flow?.confirm()}>
              They match
            </Button>
          </>
        }
      >
        <EmojiGrid emoji={view.emoji} />
      </Modal>
    );
  }
  if (view.step === "confirming") {
    return (
      <Modal title="Almost there" onClose={cancel} width={440}>
        <Waiting text="Waiting for the other device to confirm…" />
      </Modal>
    );
  }
  if (view.step === "done") {
    return (
      <Modal title="Verified" onClose={close} width={420} footer={<Button variant="primary" onClick={close}>Done</Button>}>
        <div className="flex flex-col items-center gap-3 px-6 pt-1 pb-6 text-center">
          <CircleCheck size={40} strokeWidth={1.4} className="text-success" />
          <p className="text-[15px] font-medium text-ink">This device is verified</p>
          <p className="text-[13px] text-muted">Your encrypted messages will now be shared securely.</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Verification stopped" onClose={close} width={420} footer={<Button onClick={close}>Close</Button>}>
      <p className="px-6 pb-5 text-[14px] leading-[21px] text-muted">{view.reason}</p>
    </Modal>
  );
}
