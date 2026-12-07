import { useUi } from "@/stores/ui";
import { useBubbleContext } from "./bubble-context";

/**
 * A sender's name on their first message in a group, in their colour in this
 * conversation (no two people the same, like WhatsApp). `inside`: at the top of
 * their bubble; otherwise above it (an app card, someone typing). Click: their profile.
 */
export function SenderName({ userId, name, isAgent, roomId, inside = false }: { userId: string; name: string; isAgent: boolean; roomId?: string; inside?: boolean }) {
  const { nameColor } = useBubbleContext();
  return (
    <button
      type="button"
      onClick={() => useUi.getState().set({ modal: { type: "member", userId, roomId } })}
      title={isAgent ? `${name}: agent profile` : `${name}'s profile`}
      data-sender-name={userId}
      className={`block max-w-full truncate text-left text-[13px] leading-[18px] font-semibold hover:underline ${inside ? "mb-0.5" : "mb-1 ml-3"}`}
      style={{ color: nameColor(userId) }}
    >
      {name}
    </button>
  );
}
