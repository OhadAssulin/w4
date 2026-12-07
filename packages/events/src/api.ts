// HTTP contract of the W4 API service (services/api).
// Clients authenticate with their Matrix access token:
//   Authorization: Bearer <matrix access token>
// The API verifies it against the homeserver (/whoami).
import { z } from "zod";

/** A handle: 3-24 lowercase letters, digits, "_" or ".". */
export const HANDLE_RE = /^[a-z0-9_.]{3,24}$/;

// ---------- Auth ----------

export const AuthProviders = z.object({
  /** OIDC providers configured on this server, e.g. ["google", "apple"]. */
  oidc: z.array(z.enum(["google", "apple"])),
  email: z.boolean(),
  /** Email sign-in needs no code: POST /auth/email/direct signs you straight in. */
  emailDirect: z.boolean().optional(),
  phone: z.boolean(),
});
export type AuthProviders = z.infer<typeof AuthProviders>;

export const EmailStart = z.object({ email: z.string().email() });
export const EmailDirect = EmailStart;
export const PhoneStart = z.object({ phone: z.string().min(6).max(20) });
export const CodeVerify = z.object({
  /** The email or phone the code was sent to. */
  target: z.string(),
  code: z.string().regex(/^\d{6}$/),
});
/** Magic link / OIDC callback hands the desktop app a one-time code. */
export const ExchangeCode = z.object({ code: z.string().min(16) });

/** Result of any successful sign-in. */
export const LoginResult = z.object({
  /** Short-lived JWT for Matrix login type org.matrix.login.jwt. */
  matrixLoginToken: z.string(),
  homeserverUrl: z.string(),
  userId: z.string(),
  /** True the first time this person signs in: show onboarding. */
  isNew: z.boolean(),
});
export type LoginResult = z.infer<typeof LoginResult>;

// ---------- Profiles ----------

/** Shown for accounts that haven't set a name yet. */
export const DEFAULT_DISPLAY_NAME = "W4 member";

/** GET /handles/check?handle=… — the same rules PATCH /me enforces. */
export const HandleCheck = z.object({
  status: z.enum(["available", "yours", "taken", "reserved"]),
  /** Why the handle can't be used (reserved only). */
  reason: z.string().optional(),
});
export type HandleCheck = z.infer<typeof HandleCheck>;

export const Profile = z.object({
  userId: z.string(),
  displayName: z.string(),
  /** Unique, user-chosen handle without "@", e.g. "maya". */
  handle: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** Short status line. */
  bio: z.string().default(""),
  isAgent: z.boolean().default(false),
});
export type Profile = z.infer<typeof Profile>;

export const ProfileUpdate = z.object({
  displayName: z.string().min(1).max(60).optional(),
  handle: z.string().regex(HANDLE_RE).optional(),
  avatarUrl: z.string().nullable().optional(),
  bio: z.string().max(160).optional(),
  /** Let people who have my email/phone find me. */
  discoverable: z.boolean().optional(),
});

export const Me = Profile.extend({
  email: z.string().nullable(),
  phone: z.string().nullable(),
  discoverable: z.boolean(),
  onboarded: z.boolean(),
  /** Room id of the DM with the go-to agent picked in onboarding, once created. */
  personalAgentRoomId: z.string().nullable(),
});
export type Me = z.infer<typeof Me>;

// ---------- Social ----------

/**
 * Contact discovery. The client hashes each normalised contact as
 * sha256(`${value} ${medium} ${pepper}`) in base64url, where pepper comes
 * from GET /contacts/pepper (same scheme as Matrix identity servers v2).
 */
export const ContactLookup = z.object({
  hashes: z.array(z.string()).max(1000),
});
export const ContactMatch = z.object({ hash: z.string(), profile: Profile });

export const FriendRequest = z.object({
  id: z.string(),
  from: Profile,
  to: Profile,
  message: z.string().default(""),
  status: z.enum(["pending", "accepted", "declined", "cancelled"]),
  createdAt: z.string(),
});
export type FriendRequest = z.infer<typeof FriendRequest>;

export const Friend = z.object({
  profile: Profile,
  /** Encrypted DM room shared with this friend, once created. */
  dmRoomId: z.string().nullable(),
  since: z.string(),
});
export type Friend = z.infer<typeof Friend>;

export const CreateInvite = z.object({
  /** Optional room to bring the new person into. */
  roomId: z.string().optional(),
  roomName: z.string().optional(),
});
export const Invite = z.object({
  token: z.string(),
  url: z.string(),
  inviter: Profile,
  roomName: z.string().nullable(),
  expiresAt: z.string(),
});
export type Invite = z.infer<typeof Invite>;

// ---------- Realtime notifications (GET /events, Server-Sent Events) ----------

export const SocialEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("friend_request"), request: FriendRequest }),
  z.object({ type: z.literal("friend_accepted"), friend: Friend }),
  /** Someone redeemed my invite link for a room: my client should invite them. */
  z.object({ type: z.literal("invite_redeemed"), roomId: z.string(), profile: Profile }),
  z.object({ type: z.literal("profile_updated"), profile: Profile }),
]);
export type SocialEvent = z.infer<typeof SocialEvent>;
