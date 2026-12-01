import { LogoMark } from "@/components/common/Logo";

export function Splash({ label }: { label?: string }) {
  return (
    <div className="drag flex h-full flex-col items-center justify-center gap-5 bg-bg">
      <div className="animate-pop">
        <LogoMark size={56} />
      </div>
      {label && <p className="animate-fade-up text-[14px] text-muted">{label}</p>}
    </div>
  );
}
