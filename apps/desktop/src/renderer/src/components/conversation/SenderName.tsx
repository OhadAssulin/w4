import { hashTint, tintStyle } from "@/components/common/tints";
import { agentRecord } from "@/core/identity";

/** A sender's name above their first bubble in a group, in their own tint. */
export function SenderName({ userId, name, isAgent }: { userId: string; name: string; isAgent: boolean }) {
  const seed = isAgent ? (agentRecord(userId)?.id ?? userId) : userId;
  return (
    <span className="mb-1 ml-3 block text-[12.5px] leading-[16px] font-semibold" style={{ color: tintStyle(hashTint(seed)).color }}>
      {name}
    </span>
  );
}
