import { Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { errorMessage } from "@/core/api";
import { sendText } from "@/core/matrix/messages";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";
import { RoomPicker } from "./RoomPicker";

export function ShareUrlModal({ url, title, onClose }: { url: string; title?: string; onClose: () => void }) {
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const share = async () => {
    if (!room) return;
    setBusy(true);
    const toast = useUi.getState().toast;
    try {
      const text = note.trim();
      await sendText(room.roomId, text ? `${text}\n${url}` : url);
      toast(`Shared to ${room.name}`, "success");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Share to a conversation"
      onClose={onClose}
      width={500}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!room} loading={busy} onClick={() => void share()}>
            {room ? `Share to ${room.name}` : "Share"}
          </Button>
        </>
      }
    >
      <div className="mx-4 mb-3 flex items-center gap-3 rounded-[10px] border border-lavender-line bg-lavender-card px-3.5 py-2.5">
        <Link2 size={16} className="shrink-0 text-accent" />
        <span className="min-w-0">
          {title && <span className="block truncate text-[14px] font-medium text-ink">{title}</span>}
          <span className="block truncate text-[12px] text-accent-link">{url}</span>
        </span>
      </div>
      <div className="px-4 pb-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add a note (optional)"
          aria-label="Note"
          onKeyDown={(e) => e.key === "Enter" && void share()}
          className="h-10 w-full rounded-[9px] border border-line bg-surface px-3 text-[14px] text-ink outline-none placeholder:text-faint focus:border-lavender-card-line focus:shadow-[var(--w4-focus)]"
        />
      </div>
      <RoomPicker onPick={setRoom} selectedRoomId={room?.roomId ?? null} />
    </Modal>
  );
}
