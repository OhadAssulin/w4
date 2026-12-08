// The calls API the UI uses. LiveKit (~550 KB) comes with controller.ts, which
// loads with the first call, not at startup; until then there's no call, so
// the rest answer the way the controller would with none.
import type { DeviceKind } from "./devices";
import type { MediaStats } from "./controller";
import { stopRinging } from "./ringtone";
import { setPreferredDevice } from "./devices";
import { useCalls } from "./store";

type Controller = typeof import("./controller");
let loaded: Controller | null = null;
let loading: Promise<Controller> | null = null;
const controller = () => (loading ??= import("./controller").then((m) => (loaded = m)));

export { startRinging, stopRinging } from "./ringtone";
export type { MediaStats };

export async function startCall(roomId: string, opts: { video: boolean; ring: boolean; oneToOne?: boolean }): Promise<void> {
  return (await controller()).startCall(roomId, opts);
}

export function currentCallRoom(): string | null {
  return loaded?.currentCallRoom() ?? null;
}

export async function leaveCall(): Promise<void> {
  if (loaded) return loaded.leaveCall();
  stopRinging();
  useCalls.getState().set({ active: null, participants: [] });
}

export async function setMic(on: boolean): Promise<void> {
  await loaded?.setMic(on);
}

export async function setCamera(on: boolean): Promise<void> {
  await loaded?.setCamera(on);
}

export async function setScreenShare(on: boolean): Promise<void> {
  await loaded?.setScreenShare(on);
}

/** Use this microphone / camera / speaker from now on (and right away in a call). */
export async function switchDevice(kind: DeviceKind, deviceId: string): Promise<void> {
  if (loaded) return loaded.switchDevice(kind, deviceId);
  setPreferredDevice(kind, deviceId);
}

/** The device a call is using right now, if any. */
export function activeDevice(kind: DeviceKind): string | undefined {
  return loaded?.activeDevice(kind);
}

/** For the harness: proof that media from each remote participant decrypts and decodes. */
export async function callStats(): Promise<Record<string, MediaStats>> {
  return loaded ? loaded.callStats() : {};
}
