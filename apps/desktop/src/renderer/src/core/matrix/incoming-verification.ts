// Another of my devices (or a contact) wants to verify: show the modal.
import type { VerificationRequest } from "matrix-js-sdk/lib/crypto-api";
import { useSession } from "@/stores/session";
import { VerificationFlow } from "./verification";

let active: VerificationFlow | null = null;

export function currentVerification(): VerificationFlow | null {
  return active;
}

export function setCurrentVerification(flow: VerificationFlow | null): void {
  active?.cancel();
  active = flow;
}

export function onIncomingVerification(request: VerificationRequest): void {
  if (active) return;
  active = new VerificationFlow(request, (view) => {
    useSession.getState().set({ verification: view });
    if (view.step === "done" || view.step === "cancelled") active = null;
  });
}

export function clearVerification(): void {
  active?.cancel();
  active = null;
  useSession.getState().set({ verification: { step: "idle" } });
}
