import type { ReactNode } from "react";

function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 rounded-full transition-all duration-300 ${
            i === step ? "w-6 bg-accent" : i < step ? "w-1.5 bg-lavender-card-line" : "w-1.5 bg-line"
          }`}
        />
      ))}
    </div>
  );
}

interface Props {
  step?: number;
  total?: number;
  children: ReactNode;
  aside?: ReactNode;
}

/** Full-window layout shared by onboarding and new-device screens (welcome screen style). */
export function OnboardingFrame({ step, total, children, aside }: Props) {
  return (
    <div className="drag flex h-full overflow-y-auto bg-white">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-10 px-[134px] py-16 max-[1180px]:px-16 max-[700px]:items-start max-[700px]:px-6 max-[700px]:pt-[calc(env(safe-area-inset-top)+28px)] max-[700px]:pb-10">
        <div className="no-drag w-[460px] shrink-0 max-[700px]:w-full">
          <div className="mb-14 flex items-center justify-between">
            <span className="text-[34px] leading-none font-bold tracking-[-0.07em] text-[#656072]">w4</span>
            {step !== undefined && total !== undefined && <StepDots step={step} total={total} />}
          </div>
          <div key={step} className="animate-fade-up">
            {children}
          </div>
        </div>
        {aside && <div className="max-[1100px]:hidden">{aside}</div>}
      </div>
    </div>
  );
}

/** The soft arch backdrop from the landing page, holding a preview card. */
export function PreviewStage({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-[450px] w-[503px] items-center justify-center">
      <div
        className="absolute inset-0 rounded-[150px_150px_36px_36px] opacity-90"
        style={{ background: "linear-gradient(160deg, #f4e7ec 0%, #f6ece8 45%, #ece8f3 100%)" }}
      />
      <div className="relative w-[433px] rounded-[22px] bg-white/85 px-8 py-8 shadow-[0_18px_50px_-30px_rgba(90,60,110,0.35)] backdrop-blur-sm">
        {children}
      </div>
    </div>
  );
}

export function StepHeading({ children, lead }: { children: ReactNode; lead?: ReactNode }) {
  return (
    <>
      <h1 className="text-[44px] leading-[50px] font-bold tracking-[-0.045em] text-[#302c3c]">{children}</h1>
      {lead && <p className="mt-4 text-[15px] leading-[24px] text-[#8c8796]">{lead}</p>}
    </>
  );
}

export function Accent({ children }: { children: ReactNode }) {
  return <em className="font-serif font-normal tracking-[-0.02em] text-[#ab89ad] italic">{children}</em>;
}
