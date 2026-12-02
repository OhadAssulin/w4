import { newTab } from "@/screens/oldweb/oldweb-store";
import { Earth, PanelLeftOpen, Plus, Search, ShoppingBag } from "lucide-react";
import { useMemo } from "react";
import { IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { buildSections } from "@/core/room-model";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";

/** The sidebar when collapsed: a slim rail of icons. */
export function CollapsedRail() {
  const rooms = useRooms((s) => s.rooms);
  const sidebar = useRooms((s) => s.sidebar);
  const workspace = useUi((s) => s.workspace);
  const active = useUi((s) => activeRoomId(s.view));
  const { go, set } = useUi.getState();
  const list = useMemo(() => {
    const s = buildSections(Object.values(rooms), sidebar, workspace);
    return [...s.pinned, ...s.recent].slice(0, 12);
  }, [rooms, sidebar, workspace]);
  return (
    <aside className="drag flex h-full w-[64px] shrink-0 flex-col items-center gap-1 border-r border-[#e3dfe8] bg-sidebar pt-[44px] pb-3">
      <IconButton label="Expand sidebar" onClick={() => set({ sidebarCollapsed: false })}>
        <PanelLeftOpen size={18} />
      </IconButton>
      <IconButton label="Search" onClick={() => set({ paletteOpen: true })}>
        <Search size={18} />
      </IconButton>
      <IconButton label="New conversation" onClick={() => set({ modal: { type: "new-conversation" } })}>
        <Plus size={18} />
      </IconButton>
      <div className="my-2 h-px w-8 bg-[#e0d9e6]" />
      <div className="scroll-thin flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        {list.map((r) => (
          <IconButton key={r.roomId} label={r.name} active={r.roomId === active} onClick={() => go({ type: "room", roomId: r.roomId })} className="relative h-10 w-10">
            <NamedIcon name={r.icon} size={19} className="text-accent-icon" />
            {r.unread > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-accent" />}
          </IconButton>
        ))}
      </div>
      <IconButton label="Old Web" onClick={newTab}>
        <Earth size={18} />
      </IconButton>
      <IconButton label="Agent Store" onClick={() => go({ type: "store" })}>
        <ShoppingBag size={18} />
      </IconButton>
    </aside>
  );
}
