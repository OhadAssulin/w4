// New device on an existing account: verify with another device, or use the recovery key.
import { Check, KeyRound, Lock, MonitorSmartphone } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, Spinner } from "@/components/common/Button";
import { errorMessage } from "@/core/api";
import { recoverWithKey } from "@/core/matrix/crypto";
import { startSelfVerification } from "@/core/matrix/verification-start";
import { refreshCrypto } from "@/core/session";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Accent, OnboardingFrame, PreviewStage, StepHeading } from "./onboarding/OnboardingFrame";
import { useBrand } from "@/core/brand";

function finish(): void {
  void refreshCrypto();
  useSession.getState().set({ phase: "ready" });
}

function OptionCard(props: { icon: ReactNode; title: string; body: string; onClick?: () => void; active?: boolean; children?: ReactNode }) {
  return (
    <div className={`rounded-[14px] border bg-surface transition-colors ${props.active ? "border-lavender-card-line" : "border-line hover:border-lavender-card-line"}`}>
      <button type="button" onClick={props.onClick} className="flex w-full items-start gap-4 p-5 text-left">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-lavender-tile text-accent-icon">{props.icon}</span>
        <span>
          <span className="block text-[16px] font-semibold text-ink">{props.title}</span>
          <span className="mt-1 block text-[14px] leading-[20px] text-muted">{props.body}</span>
        </span>
      </button>
      {props.children && <div className="px-5 pb-5">{props.children}</div>}
    </div>
  );
}

function RecoveryKeyForm() {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { restored } = await recoverWithKey(value);
      useUi.getState().toast(restored > 0 ? `Restored ${restored} message keys` : "This device is verified", "success");
      finish();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) void submit();
      }}
    >
      <textarea
        autoFocus
        rows={2}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Recovery key"
        placeholder="EsTc 1a2B 3c4D …"
        spellCheck={false}
        className={`resize-none rounded-[9px] border bg-surface px-3 py-2.5 font-mono text-[14px] tracking-[0.04em] text-ink outline-none focus:shadow-[var(--w4-focus)] ${
          error ? "border-danger/60" : "border-line focus:border-lavender-card-line"
        }`}
      />
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <Button type="submit" variant="primary" disabled={!value.trim()} loading={busy} className="self-start">
        Unlock my messages
      </Button>
    </form>
  );
}

function VerifyPreview() {
  return (
    <PreviewStage>
      <Lock size={24} strokeWidth={1.7} className="text-accent-soft" />
      <h2 className="mt-6 text-[23px] font-semibold tracking-[-0.03em] text-ink">Your history stays yours.</h2>
      <p className="mt-4 text-[14px] leading-[23px] text-muted">
        Messages are end-to-end encrypted, so only devices you've confirmed can read them. Confirming takes a few seconds.
      </p>
    </PreviewStage>
  );
}

export function VerifyDevice() {
  const step = useSession((s) => s.verification.step);
  const [mode, setMode] = useState<"none" | "device" | "key">("none");
  const { name: brand } = useBrand();
  useEffect(() => {
    if (step === "done") finish();
  }, [step]);
  const waiting = mode === "device" && (step === "waiting" || step === "emoji" || step === "confirming");
  return (
    <OnboardingFrame aside={<VerifyPreview />}>
      <StepHeading lead="You're signing in on a new device. Confirm it's you to unlock your earlier messages here.">
        Confirm <Accent>it's you.</Accent>
      </StepHeading>
      <div className="mt-8 space-y-3">
        <OptionCard
          icon={<MonitorSmartphone size={21} strokeWidth={1.6} />}
          title="Verify with another device"
          body={`Open ${brand} where you're already signed in and compare a few emoji.`}
          active={mode === "device"}
          onClick={() => {
            setMode("device");
            void startSelfVerification();
          }}
        >
          {waiting && (
            <p className="flex items-center gap-2 text-[13px] text-muted">
              <Spinner size={14} className="text-accent" /> Waiting for your other device…
            </p>
          )}
          {mode === "device" && step === "done" && (
            <p className="flex items-center gap-2 text-[13px] text-success">
              <Check size={14} /> Verified
            </p>
          )}
        </OptionCard>
        <OptionCard
          icon={<KeyRound size={21} strokeWidth={1.6} />}
          title="Use your recovery key"
          body="The 48-character key you saved when you created your account."
          active={mode === "key"}
          onClick={() => setMode("key")}
        >
          {mode === "key" && <RecoveryKeyForm />}
        </OptionCard>
      </div>
      <button
        type="button"
        onClick={() => {
          useSession.getState().set({ phase: "ready" });
          useUi.getState().toast("Older messages may stay locked until you verify this device in Settings.");
        }}
        className="mt-6 text-[14px] text-accent-soft hover:text-accent"
      >
        Skip for now
      </button>
    </OnboardingFrame>
  );
}
