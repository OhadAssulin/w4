import { useEffect } from "react";
import { Toasts } from "@/components/common/Toasts";
import { VerificationModal } from "@/components/security/VerificationModal";
import { bridge } from "@/core/config";
import { boot } from "@/core/session";
import { systemBack } from "@/core/system-back";
import { useDeepLinks } from "@/hooks/useDeepLinks";
import { useFlushOnQuit } from "@/hooks/useFlushOnQuit";
import { useWindowFocus } from "@/hooks/useWindowFocus";
import { useHarness } from "@/harness/useHarness";
import { Onboarding } from "@/screens/onboarding/Onboarding";
import { Shell } from "@/screens/Shell";
import { RestoreError, Splash } from "@/screens/Splash";
import { VerifyDevice } from "@/screens/VerifyDevice";
import { Welcome } from "@/screens/welcome/Welcome";
import { useSession } from "@/stores/session";

let booted = false;

export function App() {
  const phase = useSession((s) => s.phase);
  useEffect(() => {
    if (booted) return;
    booted = true;
    void boot();
  }, []);
  useDeepLinks();
  useEffect(() => bridge.onSystemBack?.(systemBack), []);
  useFlushOnQuit();
  useWindowFocus();
  useHarness();
  return (
    <>
      {phase === "booting" && <Splash />}
      {phase === "connecting" && <Splash label="Unlocking your conversations…" />}
      {phase === "signed-out" && <Welcome />}
      {phase === "restore-error" && <RestoreError />}
      {phase === "onboarding" && <Onboarding />}
      {phase === "verify-device" && <VerifyDevice />}
      {phase === "ready" && <Shell />}
      <VerificationModal />
      <Toasts />
    </>
  );
}
