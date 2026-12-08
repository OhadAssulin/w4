import { DEFAULT_PROFILES, HOME_PROFILE } from "@w4/events";
import { Pencil } from "lucide-react";
import { useRef } from "react";
import { usePhone } from "@/hooks/usePhone";
import { useTheme } from "@/core/theme";
import { useActiveProfile } from "@/core/profiles";
import { useUi } from "@/stores/ui";
import { RoomSections } from "./RoomSections";
import { SidebarFilters } from "./SidebarFilters";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarHeader } from "./SidebarHeader";
import { SidebarResizer, useSidebarWidth } from "./SidebarResizer";
import { COMPACT_BELOW, SidebarCompact, useCompact } from "./compact";

/** Which profile you're in, above its conversations (click to edit it), and what the sidebar shows. */
function ProfileLabel() {
  const profile = useActiveProfile();
  const compact = useCompact();
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => useUi.getState().set({ modal: { type: "profile", id: profile.id } })}
        title={`${profile.name}: edit it`}
        aria-label={`Edit ${profile.name}`}
        className="mx-auto mt-1 flex h-6 w-10 items-center justify-center rounded-[7px] hover:bg-hover"
      >
        <span className="h-2 w-2 rounded-full" style={{ background: profile.color }} />
      </button>
    );
  }
  return (
    <div className="mx-[13px] mt-1 flex h-7 items-center gap-1">
      <button
        type="button"
        onClick={() => useUi.getState().set({ modal: { type: "profile", id: profile.id } })}
        title={`Edit ${profile.name}`}
        className="group/profile flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-[7px] px-[10px] text-left text-[12px] font-semibold tracking-[0.04em] text-muted uppercase hover:bg-hover"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: profile.color }} />
        <span className="truncate">{profile.name}</span>
        <Pencil size={11} className="ml-auto shrink-0 opacity-0 group-hover/profile:opacity-100 pointer-coarse:opacity-60" />
      </button>
      <SidebarFilters profile={profile.id} />
    </div>
  );
}

/** Like Arc: each profile tints the sidebar with its colour. Personal keeps the plain look until you give it a colour of your own. */
/** The profile's colour, lightly, behind the sidebar (none for Personal in its own colour). */
export function sidebarTint(profile: { id: string; color: string }): string | undefined {
  const home = DEFAULT_PROFILES.find((p) => p.id === HOME_PROFILE);
  if (profile.id === HOME_PROFILE && profile.color.toLowerCase() === home?.color.toLowerCase()) return undefined;
  return `color-mix(in srgb, ${profile.color} 9%, var(--w4-sidebar))`;
}

/** `floating`: undocked, sliding out over the content (FloatingSidebar draws its frame). */
export function Sidebar({ floating = false }: { floating?: boolean }) {
  const phone = usePhone();
  const { modern } = useTheme();
  const aside = useRef<HTMLElement>(null);
  const width = useSidebarWidth();
  const profile = useActiveProfile();
  const fallback = modern ? 288 : 264;
  const compact = !phone && (width ?? fallback) < COMPACT_BELOW;
  const tint = sidebarTint(profile);
  return (
    <aside
      ref={aside}
      // Docked: a soft shadow off its right edge, lying over the conversation (z-10 lifts it above it).
      className={`relative flex h-full shrink-0 flex-col bg-sidebar ${phone ? "min-h-0 w-full flex-1" : floating ? "" : "z-10 border-r border-line shadow-[4px_0_16px_-8px_rgba(20,16,36,0.22)]"}`}
      style={{ ...(phone ? {} : { width: width ?? fallback }), ...(tint ? { background: tint } : {}) }}
      aria-label="Conversations"
      data-compact={compact ? "" : undefined}
    >
      <SidebarCompact.Provider value={compact}>
        <SidebarHeader floating={floating} />
        <ProfileLabel />
        <RoomSections />
        <SidebarFooter />
      </SidebarCompact.Provider>
      {!phone && <SidebarResizer aside={aside} fallback={fallback} />}
    </aside>
  );
}
