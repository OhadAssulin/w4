// What the timeline tells each row about how to draw: group chats name senders,
// each in their own colour (core/name-colors).
import { createContext, useContext } from "react";
import { nameColor } from "@/core/name-colors";

export interface BubbleContextValue {
  group: boolean;
  /** A sender's name colour in this conversation. */
  nameColor: (userId: string) => string;
}

export const BubbleContext = createContext<BubbleContextValue>({ group: false, nameColor: (userId) => nameColor(undefined, userId) });
export const useBubbleContext = () => useContext(BubbleContext);
