// Who may add you to groups without asking: your contacts and the agents acting
// for them, unless you turn it off (then their invites wait in Invites, like
// anyone else's). Kept in your account data (w4.privacy): the same on all your devices.
import { PrivacyPrefs, W4 } from "@w4/events";
import { create } from "zustand";
import { writeAccountData } from "./continuity/account-data";
import { mx } from "./matrix/client";

const parsePrivacy = (raw: unknown): PrivacyPrefs => {
  const parsed = PrivacyPrefs.safeParse(raw ?? {});
  return parsed.success ? parsed.data : PrivacyPrefs.parse({});
};

export const usePrivacy = create<{ prefs: PrivacyPrefs }>(() => ({ prefs: parsePrivacy(undefined) }));

/** From the account data (engine: on start and when another device changes it). */
export function setPrivacyPrefs(raw: unknown): void {
  usePrivacy.setState({ prefs: parsePrivacy(raw) });
}

export async function savePrivacyPrefs(patch: Partial<PrivacyPrefs>): Promise<void> {
  const before = usePrivacy.getState().prefs;
  const next = { ...before, ...patch };
  usePrivacy.setState({ prefs: next });
  try {
    await writeAccountData(mx(), W4.PRIVACY, next);
  } catch (err) {
    usePrivacy.setState({ prefs: before });
    throw err;
  }
}
