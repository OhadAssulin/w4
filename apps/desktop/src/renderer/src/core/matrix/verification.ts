// SAS (emoji) verification between two of the user's devices or with another person.
import {
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent,
  type ShowSasCallbacks,
  type VerificationRequest,
  type Verifier,
} from "matrix-js-sdk/lib/crypto-api";
import { mx } from "./client";

export type VerificationView =
  | { step: "idle" }
  | { step: "waiting"; self: boolean }
  | { step: "incoming"; self: boolean; otherName: string }
  | { step: "emoji"; emoji: [string, string][] }
  | { step: "confirming" }
  | { step: "done" }
  | { step: "cancelled"; reason: string };

type Listener = (view: VerificationView) => void;

export class VerificationFlow {
  private sas: ShowSasCallbacks | null = null;
  private verifier: Verifier | null = null;
  private view: VerificationView = { step: "idle" };

  constructor(
    private request: VerificationRequest,
    private onChange: Listener,
  ) {
    request.on(VerificationRequestEvent.Change, this.update);
    this.update();
  }

  private set(view: VerificationView): void {
    this.view = view;
    this.onChange(view);
  }

  private update = (): void => {
    const r = this.request;
    switch (r.phase) {
      case VerificationPhase.Requested:
        if (r.initiatedByMe) this.set({ step: "waiting", self: r.isSelfVerification });
        else this.set({ step: "incoming", self: r.isSelfVerification, otherName: r.otherUserId });
        break;
      case VerificationPhase.Ready:
        if (r.initiatedByMe) void this.begin(() => r.startVerification("m.sas.v1"));
        else this.set({ step: "waiting", self: r.isSelfVerification });
        break;
      case VerificationPhase.Started:
        if (r.verifier && r.verifier !== this.verifier) void this.begin(async () => r.verifier as Verifier);
        break;
      case VerificationPhase.Done:
        this.set({ step: "done" });
        this.dispose();
        break;
      case VerificationPhase.Cancelled:
        if (this.view.step !== "done") this.set({ step: "cancelled", reason: cancelReason(r.cancellationCode) });
        this.dispose();
        break;
      default:
        break;
    }
  };

  private async begin(get: () => Promise<Verifier>): Promise<void> {
    if (this.verifier) return;
    try {
      const verifier = await get();
      if (this.verifier) return;
      this.verifier = verifier;
      verifier.on(VerifierEvent.ShowSas, (sas) => {
        this.sas = sas;
        this.set({ step: "emoji", emoji: (sas.sas.emoji ?? []).map(([e, n]) => [e, n]) });
      });
      verifier.on(VerifierEvent.Cancel, () => this.set({ step: "cancelled", reason: "The other device cancelled." }));
      await verifier.verify();
    } catch (err) {
      if (this.view.step !== "done") this.set({ step: "cancelled", reason: (err as Error).message || "Verification stopped." });
    }
  }

  async accept(): Promise<void> {
    await this.request.accept();
  }

  async confirm(): Promise<void> {
    this.set({ step: "confirming" });
    await this.sas?.confirm();
  }

  mismatch(): void {
    this.sas?.mismatch();
    this.set({ step: "cancelled", reason: "The emoji didn't match, so we stopped. Nothing was shared." });
  }

  cancel(): void {
    void this.request.cancel().catch(() => undefined);
    this.dispose();
  }

  private dispose(): void {
    this.request.off(VerificationRequestEvent.Change, this.update);
  }
}

function cancelReason(code: string | null): string {
  if (code === "m.timeout") return "The request timed out. Try again.";
  if (code === "m.user") return "Verification was cancelled.";
  if (code === "m.mismatched_sas") return "The emoji didn't match.";
  return "Verification stopped.";
}

/** Ask my other signed-in devices to verify this one. */
export async function requestSelfVerification(onChange: Listener): Promise<VerificationFlow> {
  const crypto = mx().getCrypto();
  if (!crypto) throw new Error("Encryption is not available");
  const request = await crypto.requestOwnUserVerification();
  return new VerificationFlow(request, onChange);
}

export async function requestDeviceVerification(deviceId: string, onChange: Listener): Promise<VerificationFlow> {
  const client = mx();
  const crypto = client.getCrypto();
  if (!crypto) throw new Error("Encryption is not available");
  const request = await crypto.requestDeviceVerification(client.getSafeUserId(), deviceId);
  return new VerificationFlow(request, onChange);
}
