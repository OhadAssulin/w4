// The profiles at the foot of the sidebar (like Arc's spaces): click to
// switch, right-click to edit, + to add one. ⌃1…⌃9 switch from anywhere.
import { HOME_PROFILE, type SidebarProfile } from "@w4/events";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Menu } from "@/components/common/Menu";
import { deleteProfile, switchProfile, useActiveProfile, useProfiles } from "@/core/profiles";
import { useUi } from "@/stores/ui";

function ProfileButton({ p, active, index }: { p: SidebarProfile; active: boolean; index: number }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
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
        onContextMenu={(e) => {
          e.preventDefault();
          setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
        }}
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[18px] transition-all ${active ? "scale-100" : "opacity-60 grayscale-[35%] hover:opacity-100 hover:grayscale-0"}`}
        style={active ? { background: `color-mix(in srgb, ${p.color} 18%, transparent)`, boxShadow: `inset 0 0 0 1.5px ${p.color}` } : undefined}
      >
        {p.emoji ?? p.name.slice(0, 1).toUpperCase()}
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          onClose={() => setAnchor(null)}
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

export function ProfileSwitcher({ compact = false }: { compact?: boolean }) {
  const profiles = useProfiles();
  const active = useActiveProfile();
  return (
    <div className={`flex min-w-0 items-center gap-1 ${compact ? "" : "flex-1"}`} role="radiogroup" aria-label="Profiles">
      <div className="scroll-thin flex min-w-0 items-center gap-1 overflow-x-auto">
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
