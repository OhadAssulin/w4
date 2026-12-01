import { useEffect } from "react";
import { startDeviceVerification } from "@/core/matrix/verification-start";

/** Starts verifying one of my other devices; the VerificationModal takes over from here. */
export function VerifyDeviceModal({ deviceId, onClose }: { deviceId?: string; onClose: () => void }) {
  useEffect(() => {
    if (deviceId) void startDeviceVerification(deviceId);
    onClose();
  }, [deviceId, onClose]);
  return null;
}
