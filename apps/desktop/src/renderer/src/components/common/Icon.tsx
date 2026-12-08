// Icons by name (as stored in w4.room, app cards, store listings). The ones a
// conversation can pick are built in; any other lucide name loads the whole icon
// set the first time one is drawn (all-icons.ts, its own chunk: ~700 KB that
// startup no longer parses).
import { useEffect, useState } from "react";
import {
  AppWindow, Baby, BookOpen, BriefcaseBusiness, Calendar, Camera, Car, ChartColumn, Code, Dumbbell, GraduationCap, Guitar,
  Heart, House, Leaf, MessageCircle, Music, Newspaper, Palette, Plane, ShoppingBag, Sparkles, Tv, Users, Utensils,
  type LucideProps,
} from "lucide-react";

type IconComp = typeof MessageCircle;

function pascal(name: string): string {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

const BUILT_IN: Record<string, IconComp> = {
  AppWindow, Baby, BookOpen, BriefcaseBusiness, Calendar, Camera, Car, ChartColumn, Code, Dumbbell, GraduationCap, Guitar,
  Heart, House, Leaf, MessageCircle, Music, Newspaper, Palette, Plane, ShoppingBag, Sparkles, Tv, Users, Utensils,
};

let all: Record<string, IconComp> | null = null;
let loading: Promise<void> | null = null;
const loadAll = () =>
  (loading ??= import("./all-icons").then((m) => {
    all = m.icons as Record<string, IconComp>;
  }));

/** Renders a lucide icon by its kebab-case name (as stored in w4.room / app cards). */
export function NamedIcon({ name, ...props }: LucideProps & { name: string }) {
  const key = pascal(name);
  const known = BUILT_IN[key] ?? all?.[key];
  const [, loaded] = useState(0);
  useEffect(() => {
    if (known || all) return;
    let live = true;
    void loadAll().then(() => live && loaded((n) => n + 1));
    return () => {
      live = false;
    };
  }, [known]);
  // Until the set arrives: the icon's space, empty (the row doesn't shift when it draws).
  if (!known && !all) return <svg aria-hidden="true" width={props.size ?? 24} height={props.size ?? 24} className={props.className} />;
  const Comp = known ?? MessageCircle;
  return <Comp strokeWidth={1.6} {...props} />;
}

export const ROOM_ICON_CHOICES = [
  "message-circle", "users", "guitar", "plane", "chart-column", "newspaper", "tv", "house", "heart",
  "briefcase-business", "calendar", "utensils", "music", "book-open", "sparkles", "shopping-bag",
  "graduation-cap", "dumbbell", "camera", "palette", "code", "leaf", "baby", "car",
];
