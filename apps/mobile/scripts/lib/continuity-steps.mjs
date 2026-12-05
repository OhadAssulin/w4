// Harness steps the continuity tests share: setting things up on the Mac, checking
// they followed you to a phone, and picking up a handoff on any device.
import { SIGNIN_STEPS } from "../../../desktop/scripts/harness-steps.mjs";

export const INLINE = "[aria-label='Open in the side panel']";
export const BANNER = "[aria-label='Continue from your other device']";
const COMPOSER = "Message everyone…";

/** Mac: sign up; in Haring's conversation move a view to the side panel and save it; pin `site`; end in Noa's. */
export function macSetUp(email, handle, site, siteTitle) {
  const signup = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s.replaceAll("{ME}", email).replaceAll("{HANDLE}", handle)));
  return [
    ...signup,
    "go:agent=haring",
    "wait:Your guide to Final Art",
    "dialog-click:Start a conversation",
    "wait:I'm Haring",
    "sleep:1500",
    "permissions",
    "click:Follows along",
    "sleep:800",
    "escape",
    `type:${COMPOSER}=Show me the latest 5 tweets.`,
    "key:Enter",
    "sent",
    `wait-count:${INLINE}=1`,
    "gone-el:[data-typing]",
    "sleep:2500",
    // Haring put it inline; this person wants it in the side panel, and saved.
    "click:Open in the side panel",
    `wait-count:${INLINE}=0`,
    "sleep:1000",
    "click:Save to library",
    "sleep:1000",
    "shot:mac-1-haring",
    `open-url:${site}`,
    `wait:${siteTitle}`,
    "sleep:1500",
    "click:Pin this site (stays in the sidebar, keeps you signed in)",
    "sleep:1500",
    "shot:mac-1-site-pinned",
    "room:Noa",
    "sleep:3000",
    "state",
  ];
}

/** A phone just signed in: the pinned site is in the list; Haring's view is in the side panel there too, and saved. */
export function phoneSeesWhatFollowed(kind, siteTitle) {
  return [
    "sleep:4000",
    `wait:${siteTitle}`,
    `shot:${kind}-1-list`,
    "room:Haring",
    "sleep:2500",
    "layout:chat",
    "wait:Open app",
    `wait-count:${INLINE}=0`,
    `shot:${kind}-2-haring`,
    "click:Open app",
    "wait-el:[aria-label='Remove from library']",
    "sleep:2500",
    `shot:${kind}-3-view-saved`,
    "layout:chat",
    "sleep:600",
  ];
}

/** Pins a website on this device (it follows you to the others). */
export const pinSite = (site, title) => [`open-url:${site}`, `wait:${title}`, "sleep:1500", "click:Pin this site (stays in the sidebar, keeps you signed in)", "sleep:1500"];

/** "Continue from <label>" is offered with `draft`; Open puts you there with it in the composer. */
export function pickUp(shot, label, draft) {
  return [`wait-el:${BANNER}`, `wait:Continue from ${label}`, `wait:${draft}`, "sleep:800", `shot:${shot}-offer`, `click-in:${BANNER}|Open`, `wait-value:${COMPOSER}=${draft}`, "sleep:1200", `shot:${shot}-draft`];
}

/** Types a draft (it goes to your other devices), then leaves for the list where that applies. */
export const typeDraft = (draft, thenHome = true) => [`type:${COMPOSER}=${draft}`, "sleep:3500", ...(thenHome ? ["go:home", "sleep:2500"] : [])];
