// "It's really you": Face ID / Touch ID / fingerprint (or the phone's passcode)
// before a password is shown, copied, exported or filled. Showing and copying
// hold for a minute, as on the desktop; filling asks each time, as iOS does for
// its own passwords. A phone with no lock at all isn't asked (an unlocked Mac
// without Touch ID isn't either). Harness builds pass.
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { HARNESS_URL } from "../harness";
import { readBrandCache } from "@/core/brand-cache";

const GRACE_MS = 60_000;
let until = 0;

export async function confirmOwner(reason: string, { grace = true } = {}): Promise<boolean> {
  if (HARNESS_URL) return true;
  if (grace && Date.now() < until) return true;
  try {
    const check = await BiometricAuth.checkBiometry();
    if (!check.isAvailable && !check.deviceIsSecure) return true;
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: "Cancel",
      allowDeviceCredential: true,
      iosFallbackTitle: "Use passcode",
      androidTitle: `${readBrandCache().name} Passwords`,
      androidSubtitle: reason,
    });
    if (grace) until = Date.now() + GRACE_MS;
    return true;
  } catch {
    return false;
  }
}
