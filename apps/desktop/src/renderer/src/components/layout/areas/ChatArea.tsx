// A chat area: the conversation itself, or a topic (a named thread) of it.
import type { LayoutArea } from "@w4/events";
import { Composer } from "@/components/conversation/Composer";
import { Timeline } from "@/components/conversation/Timeline";
import { ThreadBody } from "@/components/conversation/thread/ThreadBody";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useRoomBackgroundOf } from "@/hooks/useRoomBackground";

export function ChatArea({ room, timeline, area, title }: { room: RoomSummary; timeline: RoomTimeline; area: LayoutArea; title: string }) {
  const { style: background, source: backgroundSource } = useRoomBackgroundOf(room.roomId);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg" style={background} data-background={backgroundSource}>
      {area.ref ? (
        <ThreadBody room={room} timeline={timeline} rootId={area.ref} label={`${title} messages`} />
      ) : (
        <>
          <Timeline room={room} timeline={timeline} narrow />
          <Composer room={room} timeline={timeline} narrow />
        </>
      )}
    </div>
  );
}
