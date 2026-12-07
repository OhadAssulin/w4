// A profile's icon, in black and white wherever it shows (the sidebar's
// switcher, "Move to" menus, the palette, the profile editor's choices).
// Its colour stays the profile's own elsewhere (the sidebar's tint and dot).
import type { SidebarProfile } from "@w4/events";

export function ProfileIcon({ profile, fallback = "•", className = "" }: { profile: Pick<SidebarProfile, "emoji" | "name">; fallback?: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`grayscale ${className}`}>
      {profile.emoji ?? fallback}
    </span>
  );
}

/** An emoji as a profile shows it: in black and white. */
export function ProfileEmoji({ emoji, className = "" }: { emoji: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`grayscale ${className}`}>
      {emoji}
    </span>
  );
}
