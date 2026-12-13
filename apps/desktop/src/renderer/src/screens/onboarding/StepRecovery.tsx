import { ArrowRight, Check, Lock, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { RecoveryKeyDisplay } from "@/components/security/RecoveryKeyDisplay";
import { errorMessage } from "@/core/api";
import { bootstrapEncryption } from "@/core/matrix/crypto";
import { refreshCrypto } from "@/core/session";
import { useSession } from "@/stores/session";
import { Accent, PreviewStage, StepHeading } from "./OnboardingFrame";
import { useBrand } from "@/core/brand";

// One bootstrap per session, even if the step re-mounts (React StrictMode runs effects twice).
let pending: Promise<string> | null = null;
function bootstrapOnce(): Promise<string> {
  if (!pending) {
    pending = bootstrapEncryption();
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}

export function RecoveryPreview() {
  const { name: brand } = useBrand();
  const points = ["Only your devices hold the keys", "Your recovery key restores them anywhere", `${brand} can't read it or reset it for you`];
  return (
    <PreviewStage>
      <Lock size={24} strokeWidth={1.7} className="text-accent-soft" />
      <h2 className="mt-6 text-[23px] font-semibold tracking-[-0.03em] text-ink">Private by default.</h2>
      <p className="mt-4 text-[14px] leading-[23px] text-muted">
        Every conversation is end-to-end encrypted. Your messages are readable only on devices you trust.
      </p>
      <ul className="mt-4 space-y-3.5">
        {points.map((p) => (
          <li key={p} className="flex items-center gap-3 text-[12px] text-muted">
            <Check size={14} className="text-muted" />
            {p}
          </li>
        ))}
      </ul>
    </PreviewStage>
  );
}

function KeySkeleton() {
  return (
    <div className="grid grid-cols-4 gap-3 rounded-[12px] border border-lavender-line bg-lavender-card px-5 py-4" aria-label="Creating your recovery key">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="skeleton h-5" />
      ))}
    </div>
  );
}

export function StepRecovery({ onDone }: { onDone: () => void }) {
  const alreadySetUp = useSession((s) => Boolean(s.crypto?.hasRecovery && s.crypto.accountHasCrossSigning));
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { name: brand } = useBrand();

  useEffect(() => {
    if (alreadySetUp) return;
    let live = true;
    setError(null);
    bootstrapOnce()
      .then((k) => {
        if (!live) return;
        setKey(k);
        void refreshCrypto();
      })
      .catch((err) => live && setError(errorMessage(err)));
    return () => {
      live = false;
    };
  }, [attempt, alreadySetUp]);

  if (alreadySetUp && !key) {
    return (
      <div>
        <StepHeading lead="This account already has a recovery key. Keep using the one you saved — you'll need it on new devices.">
          You're <Accent>protected.</Accent>
        </StepHeading>
        <Button variant="cta" size="lg" className="mt-8 min-w-[208px] justify-between" trailing={<ArrowRight size={17} />} onClick={onDone}>
          Continue
        </Button>
      </div>
    );
  }

  return (
    <div>
      <StepHeading lead={`This key unlocks your messages on a new device. ${brand} can't recover it for you, so keep it somewhere safe.`}>
        Save your <Accent>recovery key.</Accent>
      </StepHeading>
      <div className="mt-8">
        {error ? (
          <div className="rounded-[12px] border border-danger/30 bg-danger-soft px-4 py-3.5 text-[14px] text-danger">
            <p className="font-medium">We couldn't set up encryption.</p>
            <p className="mt-1 text-[13px] opacity-90">{error}</p>
            <div className="mt-3 flex items-center gap-3">
              <Button size="sm" icon={<RefreshCw size={14} />} onClick={() => setAttempt((a) => a + 1)}>
                Try again
              </Button>
              <button type="button" onClick={onDone} className="text-[13px] text-muted underline hover:text-ink">
                Skip for now
              </button>
            </div>
          </div>
        ) : key ? (
          <RecoveryKeyDisplay recoveryKey={key} saved={saved} onSavedChange={setSaved} />
        ) : (
          <>
            <KeySkeleton />
            <p className="mt-3 text-[13px] text-muted">Creating your keys on this device…</p>
          </>
        )}
      </div>
      {!error && (
        <Button variant="cta" size="lg" className="mt-7 min-w-[208px] justify-between" disabled={!key || !saved} trailing={<ArrowRight size={17} />} onClick={onDone}>
          Continue
        </Button>
      )}
    </div>
  );
}
