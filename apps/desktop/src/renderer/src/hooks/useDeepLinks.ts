// w4:// links: magic-link / OIDC sign-in, invite links and room links.
import { useEffect } from "react";
import type { DeepLink } from "../../../shared/ipc";
import { api, errorMessage } from "@/core/api";
import { bridge } from "@/core/config";
import { wireNotifications } from "@/core/matrix/notify";
import { signIn } from "@/core/session";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

const PENDING_INVITE = "w4.pendingInvite";

export function takePendingInvite(): string | null {
  const token = localStorage.getItem(PENDING_INVITE);
  localStorage.removeItem(PENDING_INVITE);
  return token;
}

async function handle(link: DeepLink): Promise<void> {
  const { phase } = useSession.getState();
  const ui = useUi.getState();
  if (link.kind === "auth") {
    if (phase !== "signed-out") return;
    useSession.getState().set({ phase: "connecting", error: null });
    try {
      await signIn(await api.exchange(link.code));
    } catch (err) {
      useSession.getState().set({ phase: "signed-out", error: errorMessage(err) });
    }
    return;
  }
  if (link.kind === "invite") {
    if (phase !== "ready") {
      localStorage.setItem(PENDING_INVITE, link.token);
      if (phase === "signed-out") ui.toast("Sign in to accept your invite");
      return;
    }
    ui.set({ modal: { type: "invite-link", token: link.token } });
    return;
  }
  if (phase !== "ready") return;
  if (useRooms.getState().rooms[link.roomId]) ui.go({ type: "room", roomId: link.roomId });
  else ui.toast("You're not in that conversation yet");
}

export function useDeepLinks(): void {
  useEffect(() => bridge.onDeepLink((link) => void handle(link)), []);
  useEffect(() => bridge.onNotificationClick((roomId) => roomId && useUi.getState().go({ type: "room", roomId })), []);
  useEffect(() => wireNotifications(), []);
}
