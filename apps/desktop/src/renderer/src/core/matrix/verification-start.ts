// Starts a verification I initiate and registers it as the current flow, so
// the VerificationModal can drive it. Clears itself once finished.
import { useSession } from "@/stores/session";
import { currentVerification, setCurrentVerification } from "./incoming-verification";
import { requestDeviceVerification, requestSelfVerification, type VerificationFlow, type VerificationView } from "./verification";

type Make = (onChange: (view: VerificationView) => void) => Promise<VerificationFlow>;

async function start(make: Make): Promise<void> {
  let flow: VerificationFlow | null = null;
  const publish = (view: VerificationView) => {
    useSession.getState().set({ verification: view });
    if (view.step === "done" || view.step === "cancelled") {
      setTimeout(() => {
        if (flow && currentVerification() === flow) setCurrentVerification(null);
      }, 0);
    }
  };
  useSession.getState().set({ verification: { step: "waiting", self: true } });
  try {
    flow = await make(publish);
  } catch (err) {
    useSession.getState().set({ verification: { step: "cancelled", reason: (err as Error).message || "Couldn't start verification." } });
    return;
  }
  setCurrentVerification(flow);
}

/** Ask my other signed-in devices to verify this one. */
export function startSelfVerification(): Promise<void> {
  return start(requestSelfVerification);
}

/** Verify one of my other devices from this one. */
export function startDeviceVerification(deviceId: string): Promise<void> {
  return start((cb) => requestDeviceVerification(deviceId, cb));
}
