// Screenshot harness DSL. Each step is "verb:arg"; the main process captures on "shot:<name>".
//   click:<text>  type:<label>=<value>  wait:<text>  sent  sleep:<ms>  go:<view>  room:<name>
//   layout:<chat|split|app>  open-app  palette:<query>  escape  key:<key>  scroll-top  scroll-bottom
//   join-invites  pin:<room name>  workspace:<id>  hover:<text>  dialog-click:<text> (inside the open dialog)
//   wait-el:<css>  gone-el:<css>  gone:<text>  activity-log:<ms>  completion (⌘T box autocomplete)  view  select:<label>=<option text>  timeline-calls[:answered]  call-media[:audio] (waits until someone else's audio, and video, decrypt and decode)  call-state
import { activeDevice, callStats } from "@/core/calls/calls";
import { useCalls } from "@/core/calls/store";
import { flushPendingSends } from "@/core/matrix/pending";
import { join } from "@/core/matrix/rooms-admin";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useTimeline } from "@/stores/timeline";
import { openSite } from "@/screens/oldweb/oldweb-store";
import { useUi, type Layout } from "@/stores/ui";
import { click, pasteCode, press, select, type, waitText, waitUntil } from "./dom";
import { mediaStep } from "./media-steps";
import { uiStep } from "./ui-steps";
import { deadInWindow } from "./app-region";
import { layoutStep } from "./layout-steps";
import { folderStep } from "./folder-steps";
import { conversationStep } from "./conversation-steps";
import { groupStep } from "./group-steps";
import { dragStep } from "./drag-steps";
import { appStep } from "./app-steps";
import { phoneStep } from "./phone-steps";
import { aiStep } from "./ai-steps";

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
  else if (view === "mine") ui.go({ type: "store", tab: "mine" });
  else if (view.startsWith("mine=")) ui.go({ type: "store", tab: "mine", agentId: view.slice(5) });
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

/** Waits until another participant's audio (and video) decrypt and decode: energy > 0, frames decoded. */
async function callMedia(audioOnly: boolean): Promise<string> {
  const until = Date.now() + 45_000;
  let last: Awaited<ReturnType<typeof callStats>> = {};
  while (Date.now() < until) {
    last = await callStats();
    const ok = Object.values(last).some((r) => r.audioEnergy > 0 && (audioOnly || r.framesDecoded > 10));
    const everyoneEncrypted = useCalls.getState().participants.every((p) => p.encrypted);
    if (ok && everyoneEncrypted) return `media flowing ${JSON.stringify(last)}`;
    await sleep(500);
  }
  return `FAIL no media: ${JSON.stringify(last)} encrypted=${useCalls.getState().participants.map((p) => p.encrypted).join(",")}`;
}

function callState(): string {
  const { active, participants, inCall } = useCalls.getState();
  return JSON.stringify({
    status: active?.status ?? null,
    people: participants.map((p) => ({ user: p.userId, mic: p.micOn, camera: Boolean(p.camera), screen: Boolean(p.screen), encrypted: p.encrypted })),
    inCall,
    devices: { mic: deviceName("audioinput"), camera: deviceName("videoinput") },
  });
}

async function deviceList(): Promise<MediaDeviceInfo[]> {
  return navigator.mediaDevices.enumerateDevices();
}
let knownDevices: MediaDeviceInfo[] = [];
void deviceList().then((d) => (knownDevices = d)).catch(() => undefined);
navigator.mediaDevices?.addEventListener("devicechange", () => void deviceList().then((d) => (knownDevices = d)));

function deviceName(kind: "audioinput" | "videoinput"): string | null {
  const id = activeDevice(kind);
  if (!id) return null;
  return knownDevices.find((d) => d.kind === kind && d.deviceId === id)?.label || id;
}

/** Every agent activity label shown in the typing bubble over `ms` (stops early once an app arrives). */
async function activityLog(ms: number): Promise<string> {
  const seen: string[] = [];
  const until = Date.now() + ms;
  while (Date.now() < until) {
    for (const el of document.querySelectorAll("[data-activity]")) {
      const label = el.getAttribute("data-activity") ?? "";
      const detail = el.nextElementSibling?.textContent?.replace(/^·\s*/, "") ?? "";
      const entry = detail ? `${label} (${detail})` : label;
      if (seen.at(-1) !== entry) seen.push(entry);
    }
    if (seen.length && document.body.innerText.includes("Open app")) break;
    await sleep(100);
  }
  return seen.length ? `activity: ${seen.join(" → ")}` : "FAIL no activity shown";
}

/** Call items in the open room; with `answered`, waits for one that has a duration. */
async function timelineCalls(needAnswered: boolean): Promise<string> {
  const calls = () => {
    const ui = useUi.getState();
    const items = useTimeline.getState().byRoom[ui.view.type === "room" ? ui.view.roomId : ""]?.items ?? [];
    return items.filter((i) => i.kind === "call");
  };
  const ok = () => calls().some((c) => c.outcome === "answered" && (c.durationMs ?? 0) > 0);
  if (needAnswered && !(await waitUntil(ok, 20_000))) return `FAIL no answered call with a duration: ${JSON.stringify(calls().map((c) => [c.outcome, c.durationMs]))}`;
  return JSON.stringify(calls().map((c) => ({ outcome: c.outcome, by: c.senderName, video: c.video, durationMs: c.durationMs, declinedBy: c.declinedByName })));
}

function scroll(where: "top" | "bottom"): string {
  const el = document.querySelector<HTMLElement>("[role='log']");
  if (el) el.scrollTop = where === "top" ? 0 : el.scrollHeight;
  return "ok";
}

/** Inspection steps used by the two-app tests (calls, ⌘T box, typing). */
async function inspectStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "wait-el": {
      // wait-el:<css>[@<seconds>]: until it's there (a minute, or that long: an agent's app can take two).
      const m = /^(.*)@(\d+)$/.exec(arg);
      const [css, ms] = m ? [m[1]!, Number(m[2]) * 1000] : [arg, 60_000];
      return (await waitUntil(() => Boolean(document.querySelector(css)), ms)) ? "ok" : `timeout waiting for ${css}`;
    }
    case "click-el": {
      // click-el:<css selector>: click the first element it matches.
      await waitUntil(() => Boolean(document.querySelector(arg)), 30_000);
      const el = document.querySelector<HTMLElement>(arg);
      if (!el) return `not found: ${arg}`;
      const dead = deadInWindow(el, arg);
      if (dead) return dead;
      el.click();
      return "ok";
    }
    case "wait-count": {
      // wait-count:<css selector>=<n>: until exactly n elements match.
      const at = arg.lastIndexOf("=");
      const sel = arg.slice(0, at);
      const n = Number(arg.slice(at + 1));
      const ok = await waitUntil(() => document.querySelectorAll(sel).length === n, 60_000);
      return ok ? "ok" : `timeout: ${document.querySelectorAll(sel).length} of ${sel}, wanted ${n}`;
    }
    case "gone-el":
      return (await waitUntil(() => !document.querySelector(arg), 30_000)) ? "ok" : `still there: ${arg}`;
    case "gone":
      // gone:<text>: until no visible text on screen contains it (e.g. a deleted message).
      return (await waitUntil(() => !document.body.innerText.toLowerCase().includes(arg.toLowerCase()), 30_000)) ? "ok" : `still there: "${arg}"`;
    case "activity-log":
      return activityLog(Number(arg) || 30_000);
    case "js": {
      // Evaluate an expression in the UI (debugging the iPhone app, where there's no devtools here).
      const value: unknown = await new Function(`return (async () => (${arg}))()`)();
      return `js:${typeof value === "string" ? value : JSON.stringify(value)}`.slice(0, 600);
    }
    case "completion":
      return `completion:${document.querySelector("[data-completion]")?.getAttribute("data-completion") ?? "(box closed)"}`;
    case "view":
      return JSON.stringify(useUi.getState().view);
    // wait-view:home / wait-view:room / wait-view:oldweb …: until that screen is showing.
    case "wait-view":
      return (await waitUntil(() => useUi.getState().view.type === arg, 15_000)) ? "ok" : `timeout: view is ${useUi.getState().view.type}`;
    case "timeline-calls":
      return timelineCalls(arg === "answered");
    case "call-media":
      return callMedia(arg === "audio");
    case "call-state":
      return callState();
    default:
      return null;
  }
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
    case "select": {
      const [label = "", ...rest] = arg.split("=");
      return select(label, rest.join("="));
    }
    case "dialog-click":
      return click(arg, "[role='dialog']");
    case "click-in": {
      // click-in:<css selector>|<text>: click by text inside one element.
      const at = arg.lastIndexOf("|");
      return click(arg.slice(at + 1), arg.slice(0, at));
    }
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
      openSite(arg);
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
      return (await inspectStep(verb, arg)) ?? (await uiStep(verb, arg)) ?? (await mediaStep(verb, arg)) ?? (await layoutStep(verb, arg)) ?? (await folderStep(verb, arg)) ?? (await dragStep(verb, arg)) ?? (await conversationStep(verb, arg)) ?? (await groupStep(verb, arg)) ?? (await appStep(verb, arg)) ?? (await phoneStep(verb, arg)) ?? (await aiStep(verb, arg)) ?? `unknown step ${step}`;
  }
}
