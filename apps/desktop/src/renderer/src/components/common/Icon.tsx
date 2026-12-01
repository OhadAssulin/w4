import { icons, MessageCircle, type LucideProps } from "lucide-react";

function pascal(name: string): string {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

/** Renders a lucide icon by its kebab-case name (as stored in w4.room / app cards). */
export function NamedIcon({ name, ...props }: LucideProps & { name: string }) {
  const Comp = (icons as Record<string, typeof MessageCircle>)[pascal(name)] ?? MessageCircle;
  return <Comp strokeWidth={1.6} {...props} />;
}

export const ROOM_ICON_CHOICES = [
  "message-circle", "users", "guitar", "plane", "chart-column", "newspaper", "tv", "house", "heart",
  "briefcase-business", "calendar", "utensils", "music", "book-open", "sparkles", "shopping-bag",
  "graduation-cap", "dumbbell", "camera", "palette", "code", "leaf", "baby", "car",
];
