// Screenshot harness DSL. Each step is "verb:arg"; the main process captures on "shot:<name>".
//   click:<text>  type:<label>=<value>  wait:<text>  sent  sleep:<ms>  go:<view>  room:<name>
//   layout:<chat|split|app>  open-app  palette:<query>  escape  key:<key>  scroll-top  scroll-bottom
//   join-invites  pin:<room name>  workspace:<id>  hover:<text>  dialog-click:<text> (inside the open dialog)
import { bridge } from "@/core/config";
import { flushPendingSends } from "@/core/matrix/pending";
import { join } from "@/core/matrix/rooms-admin";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi, type Layout } from "@/stores/ui";
import { click, pasteCode, press, type, waitText, waitUntil } from "./dom";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function roomByName(name: string) {
  return Object.values(useRooms.getState().rooms).find((r) => r.name.toLowerCase() === name.toLowerCase());
}

async function go(view: string): Promise<string> {
  const ui = useUi.getState();
  if (view === "store") ui.go({ type: "store" });
  else if (view === "capabilities") ui.go({ type: "store", tab: "capabilities" });
  else if (view === "developer") ui.go({ type: "store", tab: "developer" });
  else if (view.startsWith("agent=")) ui.go({ type: "store", agentId: view.slice(6) });
  else if (view === "oldweb") ui.go({ type: "oldweb" });
  else if (view === "people") ui.go({ type: "people" });
  else if (view.startsWith("settings")) ui.go({ type: "settings", tab: (view.split("=")[1] as never) ?? undefined });
  else if (view === "home") ui.go({ type: "home" });
  else return `unknown view ${view}`;
  return "ok";
}

async function openRoom(name: string): Promise<string> {
  await waitUntil(() => Boolean(roomByName(name)), 60_000);
  const room = roomByName(name);
  if (!room) return `no room ${name}`;
  useUi.getState().go({ type: "room", roomId: room.roomId });
  return "ok";
}

async function joinInvites(): Promise<string> {
  await waitUntil(() => useRooms.getState().loaded, 30_000);
  const invites = Object.values(useRooms.getState().rooms).filter((r) => r.membership === "invite");
  for (const r of invites) await join(r.roomId).catch(() => undefined);
  return `joined ${invites.length}`;
}

function scroll(where: "top" | "bottom"): string {
  const el = document.querySelector<HTMLElement>("[role='log']");
  if (el) el.scrollTop = where === "top" ? 0 : el.scrollHeight;
  return "ok";
}

export async function runStep(step: string): Promise<string> {
  const i = step.indexOf(":");
  const verb = i < 0 ? step : step.slice(0, i);
  const arg = i < 0 ? "" : step.slice(i + 1);
  switch (verb) {
    case "ready":
      await waitUntil(() => useSession.getState().phase !== "booting" && useSession.getState().phase !== "connecting", 90_000);
      return useSession.getState().phase;
    case "phase":
      return (await waitUntil(() => useSession.getState().phase === arg, 120_000)) ? "ok" : `phase is ${useSession.getState().phase}`;
    case "shot":
      return "ok";
    case "code":
      return pasteCode(arg);
    case "click":
      return click(arg);
    case "dialog-click":
      return click(arg, "[role='dialog']");
    case "type": {
      const [label = "", ...rest] = arg.split("=");
      return type(label, rest.join("="));
    }
    case "wait":
      return waitText(arg);
    case "sent":
      return (await flushPendingSends(30_000)) === 0 ? "ok" : "messages still sending";
    case "sleep":
      await sleep(Number(arg) || 500);
      return "ok";
    case "go":
      return go(arg);
    case "room":
      return openRoom(arg);
    case "layout": {
      const ui = useUi.getState();
      if (ui.view.type !== "room") return "not in a room";
      ui.setLayout(ui.view.roomId, arg as Layout);
      return "ok";
    }
    case "palette":
      useUi.getState().set({ paletteOpen: true });
      await sleep(100);
      return arg ? type("Search, ask, open", arg) : "ok";
    case "escape":
      useUi.getState().set({ paletteOpen: false, modal: null, permissionsOpen: false });
      return "ok";
    case "permissions":
      useUi.getState().set({ permissionsOpen: true });
      return "ok";
    case "modal":
      useUi.getState().set({ modal: { type: arg as never } as never });
      return "ok";
    case "key":
      return press(arg);
    case "scroll-top":
      return scroll("top");
    case "scroll-bottom":
      return scroll("bottom");
    case "join-invites":
      return joinInvites();
    case "pin": {
      const r = roomByName(arg);
      if (r) await sidebarActions.pin(r.roomId);
      return r ? "ok" : `no room ${arg}`;
    }
    case "workspace":
      useUi.getState().set({ workspace: arg as never });
      return "ok";
    case "open-url":
      bridge.oldWeb.open(arg);
      useUi.getState().go({ type: "oldweb" });
      return "ok";
    case "read-recovery-key": {
      const el = document.querySelector("[aria-label='Recovery key']");
      return `KEY:${(el?.textContent ?? "").replace(/\s+/g, " ").trim()}`;
    }
    case "state":
      return JSON.stringify({
        phase: useSession.getState().phase,
        userId: useSession.getState().userId,
        firstSyncMs: useSession.getState().firstSyncMs,
        rooms: Object.values(useRooms.getState().rooms).map((r) => r.name),
      });
    default:
      return `unknown step ${step}`;
  }
}
