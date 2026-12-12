// The profiles at the foot of the sidebar (like Arc's spaces): click to
// switch, right-click to edit, + to add one. ⌃1…⌃9 switch from anywhere.
import { HOME_PROFILE, type SidebarProfile } from "@w4/events";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Menu } from "@/components/common/Menu";
import { useRowMenu } from "@/hooks/useRowMenu";
import { deleteProfile, switchProfile, useActiveProfile, useProfiles } from "@/core/profiles";
import { useUi } from "@/stores/ui";
import { ProfileGlyph } from "./ProfileIcon";

/** A profile's tile: its colour, light; the one you're in a little stronger, with a ring of it. */
function tileStyle(color: string, active: boolean) {
  return {
    background: `color-mix(in srgb, ${color} ${active ? 22 : 13}%, transparent)`,
    ...(active ? { boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 75%, transparent)` } : {}),
  };
}

function ProfileButton({ p, active, index }: { p: SidebarProfile; active: boolean; index: number }) {
  const { anchor, close, bind } = useRowMenu();
  return (
    <>
      <button
        type="button"
        role="radio"
        aria-checked={active}
        aria-label={`${p.name} profile`}
        title={`${p.name}${index < 9 ? ` · ⌃${index + 1}` : ""}`}
        onClick={() => switchProfile(p.id)}
        onDoubleClick={() => useUi.getState().set({ modal: { type: "profile", id: p.id } })}
        {...bind}
        // In the profile's colour: its icon, and a tile of the same shape and colour behind it (stronger, with a ring, for the one you're in).
        className={`relative flex h-9 w-9 select-none [-webkit-touch-callout:none] shrink-0 items-center justify-center rounded-[10px] text-[18px] transition-all ${active ? "scale-100" : "opacity-80 hover:opacity-100"}`}
        style={tileStyle(p.color, active)}
      >
        <ProfileGlyph profile={p} color={p.color} fallback={p.name.slice(0, 1).toUpperCase()} />
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          onClose={close}
          width={200}
          items={[
            { label: `Edit ${p.name}…`, icon: <Pencil size={15} />, onSelect: () => useUi.getState().set({ modal: { type: "profile", id: p.id } }) },
            ...(p.id === HOME_PROFILE
              ? []
              : [
                  {
                    label: "Delete",
                    icon: <Trash2 size={15} />,
                    danger: true,
                    divider: true,
                    onSelect: () => confirm(`Delete ${p.name}? Its conversations and websites move to Personal.`) && void deleteProfile(p.id),
                  },
                ]),
          ]}
        />
      )}
    </>
  );
}

export function ProfileSwitcher({ compact = false, vertical = false }: { compact?: boolean; vertical?: boolean }) {
  const profiles = useProfiles();
  const active = useActiveProfile();
  return (
    <div className={`flex min-w-0 items-center gap-1 ${vertical ? "flex-col" : compact ? "" : "flex-1"}`} role="radiogroup" aria-label="Profiles">
      <div className={`scroll-thin flex min-w-0 items-center gap-1 ${vertical ? "max-h-[200px] flex-col overflow-y-auto" : "overflow-x-auto"}`}>
        {profiles.map((p, i) => (
          <ProfileButton key={p.id} p={p} index={i} active={p.id === active.id} />
        ))}
      </div>
      {profiles.length < 12 && (
        <button
          type="button"
          aria-label="New profile"
          title="New profile"
          onClick={() => useUi.getState().set({ modal: { type: "profile" } })}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <Plus size={17} strokeWidth={1.7} />
        </button>
      )}
    </div>
  );
}
