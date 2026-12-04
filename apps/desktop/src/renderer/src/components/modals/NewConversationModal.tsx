import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { NamedIcon, ROOM_ICON_CHOICES } from "@/components/common/Icon";
import { Modal } from "@/components/common/Modal";
import { api, errorMessage } from "@/core/api";
import { createRoom, ensureDm } from "@/core/matrix/rooms-admin";
import { useUi } from "@/stores/ui";
import { ParticipantPicker, useCandidates, type Candidate } from "./ParticipantPicker";
import { checkoutFirst } from "@/screens/store/access";

interface Props {
  initialAgent?: string;
  initialUser?: string;
  onClose: () => void;
}

export function NewConversationModal({ initialAgent, initialUser, onClose }: Props) {
  const candidates = useCandidates();
  const initial = useMemo(() => candidates.filter((c) => c.userId === initialAgent || c.userId === initialUser), [candidates, initialAgent, initialUser]);
  const [selected, setSelected] = useState<Candidate[]>(initial);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = (c: Candidate) => setSelected((s) => (s.some((x) => x.userId === c.userId) ? s.filter((x) => x.userId !== c.userId) : [...s, c]));
  const single = selected.length === 1 && !name.trim() ? selected[0] : undefined;
  const hasAgent = selected.some((c) => c.isAgent);
  const kind = single ? (single.isAgent ? "agent" : "dm") : hasAgent && name.trim() ? "activity" : "group";
  const defaultIcon = kind === "group" ? "users" : kind === "activity" ? "sparkles" : "message-circle";

  const create = async () => {
    if (checkoutFirst(selected.map((c) => c.userId))) return;
    setBusy(true);
    try {
      let roomId: string;
      if (single) {
        roomId = (await ensureDm(single.userId)).roomId;
        if (!single.isAgent) void api.setDm(single.userId, roomId).catch(() => undefined);
      } else {
        roomId = await createRoom({
          name: name.trim() || selected.map((c) => c.name.split(" ")[0]).join(", "),
          meta: { kind, icon: icon ?? defaultIcon },
          invite: selected.map((c) => c.userId),
        });
      }
      onClose();
      useUi.getState().go({ type: "room", roomId });
    } catch (err) {
      useUi.getState().toast(errorMessage(err) || "Couldn't create the conversation. Try again.", "error");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New conversation"
      subtitle="Bring people and agents together. Every conversation is end-to-end encrypted."
      onClose={onClose}
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={selected.length === 0 && !name.trim()} loading={busy} onClick={() => void create()}>
            {single ? `Message ${single.name.split(" ")[0]}` : "Create conversation"}
          </Button>
        </>
      }
    >
      <div className="px-6 pb-5">
        <ParticipantPicker
          candidates={candidates}
          selected={selected}
          onToggle={toggle}
          emptyText="No friends yet — add people from People, or pick an agent."
        />
        <div className="mt-4 flex gap-3">
          <label className="flex-1">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Name {single ? "(optional — makes it a group)" : "(optional)"}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={hasAgent ? "My next guitar" : "Weekend crew"}
              className="h-10 w-full rounded-[8px] border border-line px-3 text-[14px] outline-none focus:border-lavender-card-line focus:shadow-[var(--w4-focus)]"
            />
          </label>
        </div>
        {!single && (
          <div className="mt-3">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Icon</span>
            <div className="grid grid-cols-12 gap-1">
              {ROOM_ICON_CHOICES.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Icon ${i}`}
                  onClick={() => setIcon(i)}
                  className={`flex h-9 items-center justify-center rounded-[7px] ${(icon ?? defaultIcon) === i ? "bg-lavender-row text-accent-strong" : "text-accent-icon hover:bg-lavender-card"}`}
                >
                  <NamedIcon name={i} size={17} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
