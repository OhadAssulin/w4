// "Show in the conversation": bring one event (an app moved back from the side
// panel) into view, and stop following the newest message until you scroll down.
import { useEffect, type RefObject } from "react";

const EVENT = "w4:reveal-event";

export function revealInTimeline(roomId: string, eventId: string): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { roomId, eventId } }));
}

export function useRevealEvent(roomId: string, list: RefObject<HTMLDivElement | null>, atBottom: RefObject<boolean>): void {
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ roomId: string; eventId: string }>).detail;
      if (d.roomId !== roomId) return;
      const reveal = () => {
        const target = list.current?.querySelector(`[data-event="${CSS.escape(d.eventId)}"]`);
        if (!target) return;
        atBottom.current = false;
        target.scrollIntoView({ block: "center" });
      };
      requestAnimationFrame(reveal);
      // Again once the app has grown to its height.
      timers.push(setTimeout(reveal, 700));
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      timers.forEach(clearTimeout);
    };
  }, [roomId, list, atBottom]);
}
