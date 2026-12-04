// "W4 as <agent>": a conversation seen from an agent's side, read-only. Any
// component that could act (send, react, approve, call) checks this first.
import { createContext, useContext } from "react";

export interface ReadOnlyView {
  agentMxid: string;
  agentName: string;
}

export const ReadOnlyContext = createContext<ReadOnlyView | null>(null);
export const useReadOnly = () => useContext(ReadOnlyContext);
