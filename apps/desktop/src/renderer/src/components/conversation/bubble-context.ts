// What the timeline tells each row about how to draw: group chats name senders.
import { createContext, useContext } from "react";

export const BubbleContext = createContext<{ group: boolean }>({ group: false });
export const useBubbleContext = () => useContext(BubbleContext);
