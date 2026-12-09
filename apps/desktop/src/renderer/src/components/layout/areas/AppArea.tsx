// An app area: one of the agents' apps, live, its state shared like everywhere else.
import type { LayoutArea } from "@w4/events";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { AppChangedBar } from "@/components/apps/AppChanged";
import { AppFrame } from "@/components/apps/AppFrame";
import { appsOf } from "@/core/layout/layout-model";
import { paginate } from "@/core/matrix/engine";
import type { RoomSummary, RoomTimeline } from "@/core/types";

export function AppArea({ room, timeline, area }: { room: RoomSummary; timeline: RoomTimeline; area: LayoutArea }) {
  const item = appsOf(timeline).find((a) => a.id === area.ref);
  const [busy, setBusy] = useState(false);
  if (!item) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-panel px-6 text-center text-[13px] text-muted">
        This app is further back in the conversation.
        {timeline.canPaginate && (
          <Button size="sm" loading={busy} onClick={() => (setBusy(true), void paginate(room.roomId).finally(() => setBusy(false)))}>
            Load it
          </Button>
        )}
      </div>
    );
  }
  return (
    <>
      <AppChangedBar roomId={room.roomId} item={item} />
      <AppFrame roomId={room.roomId} item={item} state={timeline.appStates[item.id]} members={room.members} displayMode="inline" />
    </>
  );
}
