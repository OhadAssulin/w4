import { mx } from "./client";
import { uploadPlain } from "./media";

export async function setDisplayName(name: string): Promise<void> {
  await mx().setDisplayName(name);
}

/** Avatars are public profile data, so they're uploaded unencrypted. */
export async function uploadAvatar(file: Blob): Promise<string> {
  const mxc = await uploadPlain(file, "avatar");
  await mx().setAvatarUrl(mxc);
  return mxc;
}

export async function myProfile(): Promise<{ displayName: string; avatarUrl: string | null }> {
  const client = mx();
  const p = await client.getProfileInfo(client.getSafeUserId()).catch(() => ({}) as { displayname?: string; avatar_url?: string });
  return { displayName: p.displayname ?? "", avatarUrl: p.avatar_url ?? null };
}

export interface DeviceInfo {
  deviceId: string;
  name: string;
  lastSeen: number | null;
  current: boolean;
  verified: boolean;
}

export async function listDevices(): Promise<DeviceInfo[]> {
  const client = mx();
  const crypto = client.getCrypto();
  const me = client.getSafeUserId();
  const { devices } = await client.getDevices();
  const out: DeviceInfo[] = [];
  for (const d of devices) {
    const status = await crypto?.getDeviceVerificationStatus(me, d.device_id).catch(() => null);
    out.push({
      deviceId: d.device_id,
      name: d.display_name ?? d.device_id,
      lastSeen: d.last_seen_ts ?? null,
      current: d.device_id === client.getDeviceId(),
      verified: Boolean(status?.crossSigningVerified),
    });
  }
  return out.sort((a, b) => Number(b.current) - Number(a.current) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
}
