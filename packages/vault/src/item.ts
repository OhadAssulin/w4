// A vault item: a login you saved (or imported), or a site you said never to
// save. Items are what's encrypted (crypto.ts), stored on this device and,
// later, synced (docs/plan/passwords/3-sync.md). `version` goes up on every
// change, so a device can refuse an older copy of an item.
import { z } from "zod";

/** A W4 profile id (Personal is "personal"). */
export const ProfileId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

/** Where a login is used: "https://github.com" (scheme, host, port), or an app's "android://…". */
export const Origin = z.string().min(1).max(2048);

const Base = {
  id: z.uuid(),
  profile: ProfileId,
  createdAt: z.number(),
  updatedAt: z.number(),
  version: z.number().int().min(1),
};

export const LoginItem = z.object({
  ...Base,
  kind: z.literal("login"),
  /** The first is where it was saved; the rest you added ("also use on"). */
  origins: z.array(Origin).min(1).max(20),
  username: z.string().max(500),
  password: z.string().min(1).max(1000),
  note: z.string().max(10_000).optional(),
  lastUsedAt: z.number().optional(),
  timesUsed: z.number().int().min(0),
  /** Where it came from: "chrome:Default", "dia:Profile 1"; missing if saved in W4. */
  source: z.string().max(100).optional(),
});
export type LoginItem = z.infer<typeof LoginItem>;

export const NeverItem = z.object({
  ...Base,
  kind: z.literal("never"),
  origins: z.array(Origin).length(1),
});
export type NeverItem = z.infer<typeof NeverItem>;

export const VaultItem = z.discriminatedUnion("kind", [LoginItem, NeverItem]);
export type VaultItem = z.infer<typeof VaultItem>;

/** What the UI and matching see of a login: everything but the password and the note. */
export type LoginSummary = Omit<LoginItem, "password" | "note"> & { hasNote: boolean };

export function summarize({ password: _p, note, ...rest }: LoginItem): LoginSummary {
  return { ...rest, hasNote: Boolean(note) };
}

/** "https://www.github.com/login?x" → "https://www.github.com"; null for anything that isn't a website. */
export function webOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** The host to show for an origin ("https://www.github.com" → "github.com"). */
export function displayHost(origin: string): string {
  try {
    const u = new URL(origin);
    if (u.protocol === "android:") return u.hostname || origin;
    return u.host.replace(/^www\./, "");
  } catch {
    return origin;
  }
}
