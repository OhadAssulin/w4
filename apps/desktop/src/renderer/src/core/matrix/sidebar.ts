// w4.sidebar account data: pins, workspaces, archive, muted rooms (private to the user).
import { W4, type Sidebar, type SidebarProfile, type Workspace } from "@w4/events";
import { useRooms } from "@/stores/rooms";
import { moveToWorkspace, removeProfile, setArchived, setMuted, togglePin } from "../room-model";
import { mx } from "./client";

async function write(next: Sidebar): Promise<void> {
  useRooms.getState().setSidebar(next);
  await (mx().setAccountData as unknown as (t: string, c: Sidebar) => Promise<unknown>)(W4.SIDEBAR, next);
}

const current = () => useRooms.getState().sidebar;

export const sidebarActions = {
  togglePin: (roomId: string) => write(togglePin(current(), roomId)),
  pin: (roomId: string) => (current().pinned.includes(roomId) ? Promise.resolve() : write(togglePin(current(), roomId))),
  moveTo: (roomId: string, workspace: Workspace) => write(moveToWorkspace(current(), roomId, workspace)),
  archive: (roomId: string, archived = true) => write(setArchived(current(), roomId, archived)),
  mute: (roomId: string, muted = true) => write(setMuted(current(), roomId, muted)),
  /** Saves your profiles (order, names, emoji, colours). */
  setProfiles: (profiles: SidebarProfile[]) => write({ ...current(), profiles }),
  removeProfile: (profiles: SidebarProfile[], id: string) => write(removeProfile(current(), profiles, id)),
};

export async function markRead(roomId: string): Promise<void> {
  const client = mx();
  const room = client.getRoom(roomId);
  const last = room?.getLiveTimeline().getEvents().filter((e) => e.getId()?.startsWith("$")).pop();
  if (last) await client.sendReadReceipt(last);
}
