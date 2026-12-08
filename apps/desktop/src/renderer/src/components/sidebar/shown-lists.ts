// The sidebar as it shows right now, read from the stores: where a drop, or a
// pinned folder's Move up/down, places things.
import { profilesOf } from "@w4/events";
import { buildSections } from "@/core/room-model";
import { sidebarLists } from "@/core/sidebar-lists";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

function listsIn(workspace: string) {
  const { rooms, sidebar } = useRooms.getState();
  const sections = buildSections(Object.values(rooms), sidebar, workspace);
  return { sections, ...sidebarLists(sections, sidebar, useOldWeb.getState().tabs, workspace) };
}

export const shownLists = () => listsIn(useUi.getState().workspace);

/**
 * Recent's keys as every profile shows it, this one's first. A drop there sets Recent's
 * order from now on (recentAt), so what's back at the top in another profile (a message
 * since) keeps its place there too.
 */
export function shownRecentEverywhere(): string[] {
  const here = useUi.getState().workspace;
  const others = profilesOf(useRooms.getState().sidebar).filter((p) => p.id !== here);
  return [here, ...others.map((p) => p.id)].flatMap((w) => listsIn(w).recent.map((e) => e.key));
}
