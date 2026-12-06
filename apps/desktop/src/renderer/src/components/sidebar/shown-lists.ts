// The sidebar as it shows right now, read from the stores: where a drop, or a
// pinned folder's Move up/down, places things.
import { buildSections } from "@/core/room-model";
import { sidebarLists } from "@/core/sidebar-lists";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

export function shownLists() {
  const { rooms, sidebar } = useRooms.getState();
  const workspace = useUi.getState().workspace;
  const sections = buildSections(Object.values(rooms), sidebar, workspace);
  return { sections, ...sidebarLists(sections, sidebar, useOldWeb.getState().tabs, workspace) };
}
