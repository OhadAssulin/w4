import { LogoMark } from "@/components/common/Logo";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { HeroCard, HeroHeading } from "./Hero";
import { CodeStep } from "./CodeStep";
import { ContactStep } from "./ContactStep";
import { ServerPicker } from "./ServerPicker";
import { SignInOptions } from "./SignInOptions";
import { useSession } from "@/stores/session";
import { useBrand } from "@/core/brand";

export type Medium = "email" | "phone";
type Step = { kind: "options" } | { kind: "contact"; medium: Medium; direct: boolean } | { kind: "code"; medium: Medium; target: string };

export function Welcome() {
  const [step, setStep] = useState<Step>({ kind: "options" });
  const error = useSession((s) => s.error);
  const { name: brand } = useBrand();
  return (
    <div className="drag flex h-full overflow-y-auto bg-surface">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-10 px-[134px] py-16 max-[1180px]:px-16 max-[700px]:items-start max-[700px]:px-6 max-[700px]:pt-[calc(env(safe-area-inset-top)+28px)] max-[700px]:pb-10">
        <div className="no-drag w-[420px] shrink-0 max-[700px]:w-full">
          <div className="mb-[76px] flex items-end gap-1.5 max-[700px]:mb-10">
            <LogoMark size={34} />
          </div>
          <p className="micro mb-8 text-[10px] tracking-[0.28em] text-faint">Your real workspace</p>
          {step.kind === "options" && (
            <>
              <HeroHeading />
              <p className="mt-10 max-w-[372px] text-[15px] leading-[25px] text-muted">
                Make a conversation, bring your own agent, and build something together. Real accounts, end-to-end
                encrypted, synced across your devices.
              </p>
              {error && <p className="mt-5 rounded-[8px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
              <SignInOptions onPick={(medium, direct) => setStep({ kind: "contact", medium, direct })} />
            </>
          )}
          {step.kind === "contact" && (
            <ContactStep
              medium={step.medium}
              direct={step.direct}
              onBack={() => setStep({ kind: "options" })}
              onSent={(target) => setStep({ kind: "code", medium: step.medium, target })}
            />
          )}
          {step.kind === "code" && (
            <CodeStep medium={step.medium} target={step.target} onBack={() => setStep({ kind: "contact", medium: step.medium, direct: false })} />
          )}
          <p className="mt-6 flex max-w-[360px] gap-2 text-[11px] leading-[17px] text-faint">
            <ShieldCheck size={13} className="mt-px shrink-0" />
            {brand} never asks for a password. Sign in with your email, phone, or your Google or Apple account.
          </p>
          {step.kind === "options" && <ServerPicker />}
        </div>
        <div className="max-[1100px]:hidden">
          <HeroCard />
        </div>
      </div>
    </div>
  );
}
