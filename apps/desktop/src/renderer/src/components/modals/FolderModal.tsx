// A new sidebar folder (with the conversation you made it from), or renaming one.
import { FOLDER_NAME_MAX } from "@/core/folders";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { NameModal } from "./NameModal";

export function FolderModal({ roomId, id, onClose }: { roomId?: string; id?: string; onClose: () => void }) {
  const folder = useRooms((s) => (id ? s.sidebar.folders.find((f) => f.id === id) : undefined));
  const room = useRooms((s) => (roomId ? s.rooms[roomId] : undefined));
  const renaming = Boolean(id);
  const save = async (name: string) => {
    const ui = useUi.getState();
    if (id) await sidebarActions.renameFolder(id, name);
    // A folder lives in the profile of the conversation it was made from (or the one you're in).
    else await sidebarActions.createFolder(name, room?.workspace ?? ui.workspace, roomId);
    ui.toast(renaming ? `Renamed to ${name}` : room ? `Added to ${name}` : `${name} is ready`);
  };
  return (
    <NameModal
      title={renaming ? "Rename folder" : "New folder"}
      subtitle={renaming ? undefined : room ? `“${room.name}” goes in it. Your folders are the same on all your devices.` : "Your folders are the same on all your devices."}
      label="Folder name"
      placeholder="e.g. Trips, Family, Side projects"
      initial={folder?.name ?? ""}
      max={FOLDER_NAME_MAX}
      saveLabel={renaming ? "Save" : "Create folder"}
      onSave={save}
      failure="That didn't work. Try again."
      onClose={onClose}
    />
  );
}
