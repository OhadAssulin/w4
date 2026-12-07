// Opens your one-to-one chat with someone (made on first use), from the ⌘K palette or the ⌘T box.
import { ensureDm } from "@/core/matrix/rooms-admin";
import { useUi } from "@/stores/ui";

export function openDm(userId: string): void {
  void ensureDm(userId)
    .then(({ roomId }) => useUi.getState().go({ type: "room", roomId }))
    .catch(() => useUi.getState().toast("Couldn't open that conversation", "error"));
}
