// Beside the profile's name: show everything, or only chats, apps or websites.
// Small black-and-white icons; the one on is black with a white icon.
import { AppWindow, Globe, LayoutGrid, MessageCircle } from "lucide-react";
import { useFilterIn, useSidebarFilter, type SidebarFilter } from "@/core/sidebar-filter";

const FILTERS: { id: SidebarFilter; label: string; Icon: typeof Globe }[] = [
  { id: "all", label: "Show all", Icon: LayoutGrid },
  { id: "chats", label: "Show chats", Icon: MessageCircle },
  { id: "apps", label: "Show apps", Icon: AppWindow },
  { id: "sites", label: "Show websites", Icon: Globe },
];

export function SidebarFilters({ profile }: { profile: string }) {
  const filter = useFilterIn(profile);
  return (
    <div role="group" aria-label="Show in the sidebar" className="flex shrink-0 items-center gap-0.5">
      {FILTERS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={filter === id}
          onClick={() => useSidebarFilter.getState().set(profile, id)}
          // A finger needs more than the mouse: 32 px on a phone.
          className={`flex h-6 w-6 items-center justify-center rounded-[6px] transition-colors pointer-coarse:h-8 pointer-coarse:w-8 pointer-coarse:rounded-[8px] ${filter === id ? "bg-ink text-surface" : "text-muted hover:bg-hover hover:text-ink"}`}
        >
          <Icon size={13} strokeWidth={1.9} className="pointer-coarse:size-[15px]" />
        </button>
      ))}
    </div>
  );
}
