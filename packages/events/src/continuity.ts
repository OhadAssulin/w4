// Moving between your devices (desktop ⇄ iPhone ⇄ Android): what follows you.
//  - Account data (synced by your homeserver, like your sidebar and contacts):
//    where apps live (inline / side panel), your saved apps, your pinned websites.
//  - w4.handoff, end-to-end encrypted to your own verified devices only: the
//    conversation you're in and its draft, so the other device can pick up there.
import { z } from "zod";

/** Account data "w4.apps": where you put apps and the ones you saved. */
export const AppsSync = z.object({
  places: z.record(z.string().max(255), z.enum(["inline", "panel"])).default({}),
  saved: z
    .array(z.object({ roomId: z.string().max(255), appEventId: z.string().max(255), title: z.string().max(120), icon: z.string().max(60) }))
    .max(200)
    .default([]),
});
export type AppsSync = z.infer<typeof AppsSync>;

/** One pinned website: where it was pinned, in which profile. */
export const SyncedSite = z.object({
  url: z.string().url().max(4096),
  title: z.string().max(200).default(""),
  workspace: z.string().max(64).default("personal"),
});
export type SyncedSite = z.infer<typeof SyncedSite>;

/** Account data "w4.sites": your pinned websites. */
export const SitesSync = z.object({ pinned: z.array(SyncedSite).max(100).default([]) });
export type SitesSync = z.infer<typeof SitesSync>;

/** Encrypted to-device "w4.handoff": what you were doing on the device that sent it. */
export const Handoff = z.object({
  /** The conversation open there (null: none). */
  roomId: z.string().max(255).nullable(),
  /** What you'd typed there and not sent. */
  draft: z.string().max(8000).default(""),
  /** When (ms). */
  ts: z.number(),
  /** The sending device's platform ("darwin", "ios", "android", "win32", "linux", "web"). */
  platform: z.string().max(20).default("web"),
});
export type Handoff = z.infer<typeof Handoff>;
