// Naming a group conversation (or renaming it): everyone in it sees the new name.
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { renameRoom } from "@/core/matrix/rooms-admin";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

const MAX = 80;

export function RenameRoomModal({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const room = useRooms((s) => s.rooms[roomId]);
  const [name, setName] = useState(room?.name ?? "");
  const [busy, setBusy] = useState(false);
  const clean = name.trim();
  const save = async () => {
    if (!clean || busy || clean === room?.name) return onClose();
    setBusy(true);
    const ui = useUi.getState();
    try {
      await renameRoom(roomId, clean);
      ui.toast(`Renamed to ${clean}`);
      onClose();
    } catch {
      ui.toast("Couldn't rename it. You may not be allowed to here.", "error");
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Rename conversation"
      subtitle="Everyone in it sees the new name."
      onClose={onClose}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!clean} loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="px-6 pt-1 pb-5">
        <TextField aria-label="Conversation name" value={name} maxLength={MAX} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} autoFocus />
      </div>
    </Modal>
  );
}
