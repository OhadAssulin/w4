import { useCallback, useState } from "react";
import { Modal } from "@/components/common/Modal";
import { errorMessage } from "@/core/api";
import { fallbackName } from "@/core/identity";
import { invite } from "@/core/matrix/rooms-admin";
import type { RoomSummary } from "@/core/types";
import { agentByMxid, useAgents } from "@/stores/agents";
import { useUi } from "@/stores/ui";
import { RoomPicker } from "./RoomPicker";
import { checkoutFirst } from "@/screens/store/access";

export function AddAgentToRoomModal({ agentMxid, onClose }: { agentMxid: string; onClose: () => void }) {
  const agent = useAgents((s) => agentByMxid(s, agentMxid));
  const name = agent?.name ?? fallbackName(agentMxid);
  const [busy, setBusy] = useState<string | null>(null);
  const exclude = useCallback((r: RoomSummary) => r.members.some((m) => m.userId === agentMxid), [agentMxid]);

  const add = async (room: RoomSummary) => {
    if (checkoutFirst([agentMxid], "add-to")) return onClose();
    setBusy(room.roomId);
    const { toast, go } = useUi.getState();
    try {
      await invite(room.roomId, [agentMxid]);
      toast(`${name} is joining ${room.name}`, "success");
      go({ type: "room", roomId: room.roomId });
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
      setBusy(null);
    }
  };

  return (
    <Modal
      title={`Add ${name} to a conversation`}
      subtitle={`${name} will only see this conversation, and answers when mentioned.`}
      onClose={onClose}
      width={480}
    >
      <RoomPicker exclude={exclude} onPick={(r) => void add(r)} busyRoomId={busy} emptyText={`${name} is already in all your conversations.`} />
    </Modal>
  );
}
