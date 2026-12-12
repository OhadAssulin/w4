// A profile's icon: in black and white in menus, the palette and the profile
// editor's choices; in the sidebar's switcher, one colour (the profile's own),
// on a tile of that colour (ProfileGlyph).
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

/**
 * The icon in one colour, the profile's: an emoji becomes its silhouette (the
 * glyph is transparent and its shadow, in that colour, draws its shape); a
 * profile without one shows its letter in that colour.
 */
export function ProfileGlyph({ profile, color, fallback = "•", className = "" }: { profile: Pick<SidebarProfile, "emoji" | "name">; color: string; fallback?: string; className?: string }) {
  if (!profile.emoji) {
    return (
      <span aria-hidden="true" className={`font-semibold ${className}`} style={{ color }}>
        {fallback}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={className} style={{ color: "transparent", textShadow: `0 0 0 ${color}` }}>
      {profile.emoji}
    </span>
  );
}
