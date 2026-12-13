// Pills in messages: an app picked with @ opens where it lives for you (inline:
// scrolled to and flashed; your side panel: its tab; the room's layout: its area
// flashed), loading older messages first if it's further back. An ability's pill
// puts it in your composer, to use it again.
import { EventTimeline } from "matrix-js-sdk";
import { agentListing } from "@/core/agent-records";
import type { AbilityCandidate } from "@/core/at-menu";
import { placeOf } from "@/core/app-tabs";
import { appsOf, inLayout } from "@/core/layout/layout-names";
import { mx } from "@/core/matrix/client";
import { paginate } from "@/core/matrix/engine";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { useComposerBus } from "./composer-bus";
import { revealInTimeline } from "./reveal";
import { brandName } from "@/core/brand";

const MAX_PAGES = 5;
const settle = () => new Promise((r) => setTimeout(r, 80));

/** "https://matrix.to/#/<room>/<event>" → its parts (a user link has only the first). */
export function permalinkParts(href: string): string[] {
  const hash = href.split("#/")[1] ?? "";
  return hash
    .split("?")[0]!
    .split("/")
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
}

function flash(selector: string, delay = 160): void {
  setTimeout(() => {
    const el = document.querySelector(selector);
    if (!el) return;
    el.classList.remove("w4-flash");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("w4-flash");
    setTimeout(() => el.classList.remove("w4-flash"), 1_300);
  }, delay);
}

/** Loads older messages, a few pages at most, until the app's card is in. */
async function findCard(roomId: string, eventId: string): Promise<boolean> {
  const room = mx().getRoom(roomId);
  for (let page = 0; room && !room.findEventById(eventId) && page < MAX_PAGES; page++) {
    if (room.getLiveTimeline().getPaginationToken(EventTimeline.BACKWARDS) === null) break;
    await paginate(roomId);
  }
  await settle();
  return Boolean(room?.findEventById(eventId));
}

export async function showApp(roomId: string, eventId: string): Promise<void> {
  const ui = useUi.getState();
  if (!(ui.view.type === "room" && ui.view.roomId === roomId)) ui.go({ type: "room", roomId });
  const found = await findCard(roomId, eventId);
  const timeline = useTimeline.getState().byRoom[roomId];
  const item = timeline ? appsOf(timeline).find((a) => a.id === eventId) : undefined;
  if (!found || !item) return ui.toast(`That app is further back in the conversation than ${brandName()} could load.`);
  const layout = useRooms.getState().rooms[roomId]?.layout ?? null;
  if (layout && inLayout(layout, "app", eventId)) return flash(`[data-area-app="${CSS.escape(eventId)}"]`);
  // In a room with a layout there's no side panel: the app is in the conversation.
  if (!layout && placeOf(item.card, ui.appPlaces[eventId]) === "panel") return ui.openAppIn(roomId, eventId);
  revealInTimeline(roomId, eventId);
  flash(`[data-event="${CSS.escape(eventId)}"]`, 260);
}

/** An ability's pill → "@Noa:shortlist " in the open conversation's composer, picked like from the menu. */
export function pickAbilityAgain(agent: string, name: string, shown: string): void {
  const view = useUi.getState().view;
  if (view.type !== "room") return;
  const listed = agentListing(agent)?.abilities.find((a) => a.name === name);
  const agentName = shown.slice(0, Math.max(0, shown.length - name.length - 1)) || agent;
  const pick: AbilityCandidate = { kind: "ability", agent, agentName, name, description: listed?.description ?? "", ...(listed?.hint ? { hint: listed.hint } : {}) };
  useComposerBus.getState().put(view.roomId, `@${agentName}:${name} `, undefined, [pick]);
}
