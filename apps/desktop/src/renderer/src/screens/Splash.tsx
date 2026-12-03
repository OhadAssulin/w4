import { Button } from "@/components/common/Button";
import { LogoMark } from "@/components/common/Logo";
import { boot, signOut } from "@/core/session";
import { useSession } from "@/stores/session";

export function Splash({ label }: { label?: string }) {
  return (
    <div className="drag flex h-full flex-col items-center justify-center gap-5 bg-bg">
      <div className="animate-pop">
        <LogoMark size={44} />
      </div>
      {label && <p className="animate-fade-up text-[14px] text-muted">{label}</p>}
    </div>
  );
}

export function RestoreError() {
  const error = useSession((s) => s.error);
  return (
    <div className="drag flex h-full flex-col items-center justify-center gap-4 bg-bg px-8 text-center">
      <LogoMark size={44} />
      <h1 className="mt-2 text-[20px] font-semibold text-ink">{error ?? "Something went wrong."}</h1>
      <p className="max-w-[360px] text-[14px] leading-[21px] text-muted">
        Check your connection and try again. Your messages are safe — they're stored encrypted on this device.
      </p>
      <div className="no-drag mt-2 flex gap-2">
        <Button variant="primary" onClick={() => (useSession.getState().set({ phase: "booting", error: null }), void boot())}>
          Try again
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
