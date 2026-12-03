import { usePhone } from "@/hooks/usePhone";
import { useTheme } from "@/core/theme";
import { RoomSections } from "./RoomSections";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarHeader } from "./SidebarHeader";

export function Sidebar() {
  const phone = usePhone();
  const { modern } = useTheme();
  return (
    <aside className={`flex h-full shrink-0 flex-col bg-sidebar ${phone ? "min-h-0 w-full flex-1" : `${modern ? "w-[288px]" : "w-[264px]"} border-r border-line`}`} aria-label="Conversations">
      <SidebarHeader />
      <RoomSections />
      <SidebarFooter />
    </aside>
  );
}
