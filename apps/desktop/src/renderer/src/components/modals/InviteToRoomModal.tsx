import { Copy, Link2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { api, ApiError, errorMessage } from "@/core/api";
import { invite } from "@/core/matrix/rooms-admin";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { ParticipantPicker, useCandidates, type Candidate } from "./ParticipantPicker";
import { checkoutFirst } from "@/screens/store/access";
import { useBrand } from "@/core/brand";

type Tab = "people" | "agents" | "link";

export function InviteToRoomModal({ roomId, tab: initial, onClose }: { roomId: string; tab: "people" | "agents"; onClose: () => void }) {
  const { name: brand } = useBrand();
  const room = useRooms((s) => s.rooms[roomId]);
  const [tab, setTab] = useState<Tab>(initial);
  const exclude = useMemo(() => room?.members.map((m) => m.userId) ?? [], [room]);
  const candidates = useCandidates(exclude, tab === "agents" ? "agents" : "people");
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const toast = useUi((s) => s.toast);
  const toggle = (c: Candidate) => setSelected((s) => (s.some((x) => x.userId === c.userId) ? s.filter((x) => x.userId !== c.userId) : [...s, c]));
  const send = async () => {
    if (checkoutFirst(selected.map((c) => c.userId))) return;
    setBusy(true);
    try {
      await invite(roomId, selected.map((c) => c.userId));
      toast(selected.length === 1 ? `Invited ${selected[0]?.name}` : `Invited ${selected.length} participants`, "success");
      onClose();
    } catch (err) {
      toast(errorMessage(err) || "Couldn't invite everyone. Try again.", "error");
      setBusy(false);
    }
  };
  const makeLink = async () => {
    setBusy(true);
    try {
      setLink((await api.createInvite(roomId, room?.name)).url);
    } catch (err) {
      // Some room ids (room v12) aren't accepted by the API yet: fall back to a friend invite.
      if (err instanceof ApiError && err.status === 400) {
        try {
          setLink((await api.createInvite()).url);
          toast(`Link created. Add them here once they've joined ${brand}.`);
        } catch (inner) {
          toast(errorMessage(inner), "error");
        }
      } else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Invite to ${room?.name ?? "conversation"}`}
      onClose={onClose}
      width={540}
      footer={
        tab !== "link" && (
          <>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={selected.length === 0} loading={busy} onClick={() => void send()}>Invite</Button>
          </>
        )
      }
    >
      <div className="px-6 pb-5">
        <div className="mb-4 flex gap-5 border-b border-line-soft text-[14px]">
          {(["people", "agents", "link"] as Tab[]).map((t) => (
            <button key={t} type="button" onClick={() => (setTab(t), setSelected([]))} className={`-mb-px border-b-2 pb-2 ${tab === t ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "people" ? "People" : t === "agents" ? "Agents" : "Invite link"}
            </button>
          ))}
        </div>
        {tab === "link" ? (
          <div>
            <p className="text-[14px] leading-[21px] text-muted">
              Anyone with the link can join {brand} and become your friend. You'll add them to this conversation automatically when they accept.
            </p>
            {link ? (
              <div className="mt-4 flex items-center gap-2 rounded-[9px] border border-line bg-panel px-3 py-2">
                <Link2 size={15} className="text-muted" />
                <span className="selectable min-w-0 flex-1 truncate text-[13px] text-ink">{link}</span>
                <Button size="sm" icon={<Copy size={14} />} onClick={() => void navigator.clipboard.writeText(link).then(() => toast("Link copied"))}>Copy</Button>
              </div>
            ) : (
              <Button className="mt-4" variant="primary" loading={busy} icon={<Link2 size={15} />} onClick={() => void makeLink()}>Create invite link</Button>
            )}
            <p className="mt-3 text-[12px] text-faint">Links expire after 14 days.</p>
          </div>
        ) : (
          <ParticipantPicker
            candidates={candidates}
            selected={selected}
            onToggle={toggle}
            emptyText={tab === "people" ? "Everyone you know is already here. Share an invite link instead." : "All available agents are already here."}
          />
        )}
      </div>
    </Modal>
  );
}
