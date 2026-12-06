// Naming a group conversation (or renaming it): everyone in it sees the new name.
import { renameRoom } from "@/core/matrix/rooms-admin";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { NameModal } from "./NameModal";

export function RenameRoomModal({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const room = useRooms((s) => s.rooms[roomId]);
  const save = async (name: string) => {
    if (name === room?.name) return;
    await renameRoom(roomId, name);
    useUi.getState().toast(`Renamed to ${name}`);
  };
  return (
    <NameModal
      title="Rename conversation"
      subtitle="Everyone in it sees the new name."
      label="Conversation name"
      initial={room?.name ?? ""}
      max={80}
      onSave={save}
      failure="Couldn't rename it. You may not be allowed to here."
      onClose={onClose}
    />
  );
}
