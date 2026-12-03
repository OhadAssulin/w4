import { useState } from "react";
import { Popover } from "@/components/common/Popover";
import { setMyReaction } from "@/core/matrix/messages";
import { summarizeReactions } from "@/core/reactions";
import type { Reaction } from "@/core/types";
import { useUi } from "@/stores/ui";
import { EmojiPicker } from "./EmojiPicker";
import { ReactionBar } from "./ReactionBar";

/** One reaction per person: the same emoji removes it, another replaces it. */
export function react(roomId: string, eventId: string, key: string, reactions: Reaction[]): void {
  setMyReaction(roomId, eventId, key, reactions).catch(() => useUi.getState().toast("Couldn't react. Try again."));
}

interface Props {
  roomId: string;
  eventId: string;
  reactions: Reaction[];
  anchor: DOMRect;
  onClose: () => void;
  align?: "start" | "end" | "center";
}

/** The quick bar, opening into the full picker on "+". */
export function ReactionPicker({ roomId, eventId, reactions, anchor, onClose, align = "center" }: Props) {
  const [full, setFull] = useState(false);
  const mine = summarizeReactions(reactions).mine;
  const pick = (key: string) => {
    react(roomId, eventId, key, reactions);
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} align={align} label={full ? "All emoji" : "React"}>
      {full ? <EmojiPicker mine={mine} onPick={pick} /> : <ReactionBar mine={mine} onPick={pick} onMore={() => setFull(true)} />}
    </Popover>
  );
}
