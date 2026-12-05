import { hashTint, tintStyle } from "@/components/common/tints";
import { agentRecord } from "@/core/identity";
import { useUi } from "@/stores/ui";

/** A sender's name above their first bubble in a group, in their own tint. Click: their profile. */
export function SenderName({ userId, name, isAgent, roomId }: { userId: string; name: string; isAgent: boolean; roomId?: string }) {
  const seed = isAgent ? (agentRecord(userId)?.id ?? userId) : userId;
  return (
    <button
      type="button"
      onClick={() => useUi.getState().set({ modal: { type: "member", userId, roomId } })}
      title={isAgent ? `${name}: agent profile` : `${name}'s profile`}
      className="mb-1 ml-3 block text-left text-[12.5px] leading-[16px] font-semibold hover:underline"
      style={{ color: tintStyle(hashTint(seed)).color }}
    >
      {name}
    </button>
  );
}
