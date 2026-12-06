// Deleting a sidebar folder asks what happens to its conversations: back to
// Recent (the default), or deleted too (you leave them, on all your devices).
import { profileOfFolder } from "@w4/events";
import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { sidebarActions } from "@/core/matrix/sidebar";
import { leave } from "@/core/matrix/rooms-admin";
import { buildSections } from "@/core/room-model";
import { useRooms } from "@/stores/rooms";
import { activeRoomId, useUi } from "@/stores/ui";

function Choice({ on, title, detail, names, onPick }: { on: boolean; title: string; detail: string; names?: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`flex w-full items-start gap-3 rounded-[10px] border px-3.5 py-3 text-left transition-colors ${on ? "border-accent bg-lavender-card" : "border-line hover:bg-hover"}`}
    >
      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-accent" : "border-line"}`}>
        {on && <span className="h-2 w-2 rounded-full bg-accent" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{detail}</span>
        {names && <span className="mt-1 block truncate text-[13px] leading-[18px] font-medium text-ink-2">{names}</span>}
      </span>
    </button>
  );
}

const plural = (n: number) => (n === 1 ? "1 conversation" : `${n} conversations`);

export function DeleteFolderModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { all, sidebar } = useRooms(useShallow((s) => ({ all: s.rooms, sidebar: s.sidebar })));
  const folder = sidebar.folders.find((f) => f.id === id);
  // Its conversations as the sidebar shows them (the ones you're in).
  const rooms = useMemo(() => {
    if (!folder) return [];
    const sections = buildSections(Object.values(all), sidebar, profileOfFolder(sidebar, folder));
    return [...sections.pinnedFolders, ...sections.folders].find((f) => f.folder.id === id)?.rooms ?? [];
  }, [all, sidebar, folder, id]);
  const [deleteRooms, setDeleteRooms] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!folder) return null;
  const n = rooms.length;
  const names = rooms.slice(0, 5).map((r) => r.name).join(", ") + (n > 5 ? ` and ${n - 5} more` : "");
  const run = async () => {
    setBusy(true);
    const ui = useUi.getState();
    try {
      let failed = 0;
      if (deleteRooms && n) {
        const ids = rooms.map((r) => r.roomId);
        const open = activeRoomId(ui.view);
        if (open && ids.includes(open)) ui.go({ type: "home" });
        failed = (await Promise.allSettled(ids.map((roomId) => leave(roomId)))).filter((r) => r.status === "rejected").length;
      }
      await sidebarActions.deleteFolder(id);
      if (failed) ui.toast(`Deleted ${folder.name}, but ${plural(failed)} couldn't be deleted. They're in Recent.`, "error");
      else ui.toast(deleteRooms && n ? `Deleted ${folder.name} and its ${plural(n)}` : `Deleted ${folder.name}`);
      onClose();
    } catch {
      ui.toast("That didn't work. Try again.", "error");
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Delete the folder “${folder.name}”?`}
      subtitle={n ? `What should happen to its ${plural(n)}?` : "It's empty."}
      onClose={onClose}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void run()}>
            {deleteRooms && n ? `Delete folder and ${plural(n)}` : "Delete folder"}
          </Button>
        </>
      }
    >
      {n > 0 && (
        <div className="space-y-2 px-6 pt-1 pb-5" role="radiogroup" aria-label="Its conversations">
          <Choice on={!deleteRooms} title="Keep them" detail="They go back to Recent." onPick={() => setDeleteRooms(false)} />
          <Choice
            on={deleteRooms}
            title="Delete them too"
            detail={`You leave ${n === 1 ? "it" : "them"}: gone from all your devices, and the others in ${n === 1 ? "it" : "them"} see that you left.`}
            names={names}
            onPick={() => setDeleteRooms(true)}
          />
        </div>
      )}
    </Modal>
  );
}
