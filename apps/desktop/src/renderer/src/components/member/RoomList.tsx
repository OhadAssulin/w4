// Conversations on a profile: tap one to open it.
import { RoomAvatar } from "@/components/common/RoomAvatar";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";

export function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="micro mb-2 text-[10px] text-muted">{title}</h3>
      {children}
    </section>
  );
}

export function RoomList({ rooms, detail, empty }: { rooms: RoomSummary[]; detail?: (r: RoomSummary) => string | undefined; empty: string }) {
  if (!rooms.length) return <p className="text-[13px] text-muted">{empty}</p>;
  const open = (roomId: string) => useUi.getState().go({ type: "room", roomId });
  return (
    <ul className="space-y-0.5" aria-label="Conversations">
      {rooms.map((r) => (
        <li key={r.roomId}>
          <button
            type="button"
            onClick={() => {
              useUi.getState().set({ modal: null });
              open(r.roomId);
            }}
            className="flex w-full items-center gap-2.5 rounded-[9px] px-2 py-1.5 text-left hover:bg-hover"
          >
            <RoomAvatar room={r} size={30} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-ink">{r.name}</span>
              {detail?.(r) && <span className="block truncate text-[12px] text-muted">{detail(r)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
