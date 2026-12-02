import { usePhone } from "@/hooks/usePhone";
import { RoomSections } from "./RoomSections";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarHeader } from "./SidebarHeader";

export function Sidebar() {
  const phone = usePhone();
  return (
    <aside className={`flex h-full shrink-0 flex-col bg-sidebar ${phone ? "min-h-0 w-full flex-1" : "w-[264px] border-r border-[#e3dfe8]"}`} aria-label="Conversations">
      <SidebarHeader />
      <RoomSections />
      <SidebarFooter />
    </aside>
  );
}
