// A new sidebar folder (with the conversation you made it from), or renaming one.
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { FOLDER_NAME_MAX } from "@/core/folders";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

export function FolderModal({ roomId, id, onClose }: { roomId?: string; id?: string; onClose: () => void }) {
  const folder = useRooms((s) => (id ? s.sidebar.folders.find((f) => f.id === id) : undefined));
  const room = useRooms((s) => (roomId ? s.rooms[roomId] : undefined));
  const [name, setName] = useState(folder?.name ?? "");
  const [busy, setBusy] = useState(false);
  const clean = name.trim();
  const renaming = Boolean(id);
  const save = async () => {
    if (!clean || busy) return;
    setBusy(true);
    const ui = useUi.getState();
    try {
      if (id) await sidebarActions.renameFolder(id, clean);
      // A folder lives in the profile of the conversation it was made from (or the one you're in).
      else await sidebarActions.createFolder(clean, room?.workspace ?? ui.workspace, roomId);
      ui.toast(renaming ? `Renamed to ${clean}` : room ? `Added to ${clean}` : `${clean} is ready`);
      onClose();
    } catch {
      ui.toast("That didn't work. Try again.", "error");
      setBusy(false);
    }
  };
  return (
    <Modal
      title={renaming ? "Rename folder" : "New folder"}
      subtitle={renaming ? undefined : room ? `“${room.name}” goes in it. Your folders are the same on all your devices.` : "Your folders are the same on all your devices."}
      onClose={onClose}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!clean} loading={busy} onClick={() => void save()}>
            {renaming ? "Save" : "Create folder"}
          </Button>
        </>
      }
    >
      <div className="px-6 pt-1 pb-5">
        <TextField
          aria-label="Folder name"
          placeholder="e.g. Trips, Family, Side projects"
          value={name}
          maxLength={FOLDER_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          autoFocus
        />
      </div>
    </Modal>
  );
}
