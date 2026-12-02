// Phone-sized layout (the iPhone app, or a very narrow window): one screen at a
// time — the conversation list, then a conversation (or site, store, settings)
// with a back button.
import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 700px)";

export function isPhone(): boolean {
  return typeof window !== "undefined" && window.matchMedia(QUERY).matches;
}

function subscribe(cb: () => void): () => void {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
