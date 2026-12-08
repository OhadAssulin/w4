// Microphone, camera and speaker choice. Remembered on this device and used
// for every call; switching during a call applies right away.
import { useCallback, useEffect, useState } from "react";

export type DeviceKind = "audioinput" | "videoinput" | "audiooutput";

const key = (kind: DeviceKind) => `w4.device.${kind}`;

export function preferredDevice(kind: DeviceKind): string | undefined {
  try {
    return localStorage.getItem(key(kind)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function setPreferredDevice(kind: DeviceKind, deviceId: string): void {
  try {
    localStorage.setItem(key(kind), deviceId);
  } catch {
    // Storage unavailable: the choice lasts for this call only.
  }
}

/** Devices of one kind. Names are only visible once camera/mic permission is granted, so we ask. */
export async function listDevices(kind: DeviceKind, askPermission = true): Promise<MediaDeviceInfo[]> {
  try {
    // LiveKit loads here, not at startup (the first list is when Settings → Calls or a call needs it).
    const { Room } = await import("livekit-client");
    const all = await Room.getLocalDevices(kind, askPermission && kind !== "audiooutput");
    return all.filter((d) => d.deviceId !== "" && d.deviceId !== "communications");
  } catch {
    return [];
  }
}

/** The device actually used: the remembered one if it's still plugged in, else the system default. */
export function chosenDevice(kind: DeviceKind, devices: MediaDeviceInfo[]): string | undefined {
  const want = preferredDevice(kind);
  if (want && devices.some((d) => d.deviceId === want)) return want;
  return devices.find((d) => d.deviceId === "default")?.deviceId ?? devices[0]?.deviceId;
}

export const deviceLabel = (d: MediaDeviceInfo) => (d.deviceId === "default" ? `System default${d.label ? ` (${d.label.replace(/^Default - /, "")})` : ""}` : d.label || "Unnamed device");

export interface DeviceLists {
  mics: MediaDeviceInfo[];
  cameras: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
  refresh: () => void;
}

/** Live device lists (refreshed when something is plugged in or removed). */
export function useDevices(enabled = true): DeviceLists {
  const [lists, setLists] = useState<Omit<DeviceLists, "refresh">>({ mics: [], cameras: [], speakers: [] });
  const refresh = useCallback(() => {
    void (async () => {
      const mics = await listDevices("audioinput");
      const cameras = await listDevices("videoinput");
      const speakers = await listDevices("audiooutput");
      setLists({ mics, cameras, speakers });
    })();
  }, []);
  useEffect(() => {
    if (!enabled) return;
    refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener("devicechange", refresh);
  }, [enabled, refresh]);
  return { ...lists, refresh };
}
