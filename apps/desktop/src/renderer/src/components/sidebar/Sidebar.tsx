import { RoomSections } from "./RoomSections";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarHeader } from "./SidebarHeader";

export function Sidebar() {
  return (
    <aside className="flex h-full w-[264px] shrink-0 flex-col border-r border-[#e3dfe8] bg-sidebar" aria-label="Conversations">
      <SidebarHeader />
      <RoomSections />
      <SidebarFooter />
    </aside>
  );
}
