// Harness steps for sidebar folders and phone menus:
//   hold:<text>                    press and hold a row (a conversation, a folder) like a finger on a phone; ok once its menu is open
//   folders                        the folders the sidebar shows, in order: "Trips(pinned)=Noa+Yael | Work(closed)=" ("none");
//                                  pinned: drawn in Pinned, at the top of the sidebar
//   wait-folders:<that>            until the sidebar shows exactly that
//   folder-data                    the folders in your account data, as names and conversation names
//   new-room:<name>                a conversation with only you in it (quick to make, no agent needed)
//   hover-el:<css>                 the cursor comes onto that element (and unhover-el:<css> leaves it)
//   wait-tooltip:<text>            until a tooltip saying that is showing
//   wait-text-in:<css>|<text>      until that element shows that text
//   wait-no-room:<name>            until that conversation is gone from your list (left, deleted)
import { createRoom } from "@/core/matrix/rooms-admin";
import { useRooms } from "@/stores/rooms";
import { findClickable, waitUntil } from "./dom";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the sidebar shows (the DOM, not the store): each folder, open or closed, and its rows. */
function shownFolders(): string {
  const groups = [...document.querySelectorAll<HTMLElement>("[data-folder-group]")];
  const each = groups.map((g) => {
    const name = (g.getAttribute("aria-label") ?? "?").replace(/ folder$/, "");
    const open = g.querySelector("[aria-expanded]")?.getAttribute("aria-expanded") === "true";
    const flags = [g.closest("[data-section='pinned']") ? "pinned" : "", open ? "" : "closed"].filter(Boolean);
    const rows = [...g.querySelectorAll<HTMLElement>("[aria-label^='Options for ']")]
      .map((b) => b.getAttribute("aria-label") ?? "")
      .filter((l) => !(l.startsWith("Options for the ") && l.endsWith(" folder")))
      .map((l) => l.slice("Options for ".length));
    return `${name}${flags.length ? `(${flags.join(",")})` : ""}=${rows.join("+")}`;
  });
  return each.join(" | ") || "none";
}

function folderData(): string {
  const { sidebar, rooms } = useRooms.getState();
  const name = (id: string) => rooms[id]?.name ?? id;
  return JSON.stringify(sidebar.folders.map((f) => ({ name: f.name, profile: f.profile, pinned: Boolean(f.pinned), rooms: f.rooms.map(name) })));
}

async function hold(text: string): Promise<string> {
  await waitUntil(() => Boolean(findClickable(text)), 20_000);
  const el = findClickable(text);
  if (!el) return `not found: ${text}`;
  const r = el.getBoundingClientRect();
  const touch = new Touch({ identifier: 7, target: el, clientX: r.left + Math.min(40, r.width / 2), clientY: r.top + r.height / 2 });
  el.dispatchEvent(new TouchEvent("touchstart", { touches: [touch], targetTouches: [touch], changedTouches: [touch], bubbles: true, cancelable: true }));
  await sleep(650);
  const end = new TouchEvent("touchend", { touches: [], changedTouches: [touch], bubbles: true, cancelable: true });
  el.dispatchEvent(end);
  // The lift after a long press isn't a tap: the row mustn't also open.
  if (!end.defaultPrevented) return "failed: the lift wasn't kept from being a tap";
  return (await waitUntil(() => Boolean(document.querySelector("[role='menu']")), 2000)) ? "ok" : "not found: its menu";
}

export async function folderStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "hold":
      return hold(arg);
    case "folders":
      return shownFolders();
    case "wait-folders": {
      // Another device's change arrives with the next sync.
      const ok = await waitUntil(() => shownFolders() === arg, 60_000);
      return ok ? `ok (${shownFolders()})` : `timeout: the sidebar shows ${shownFolders()}`;
    }
    case "folder-data":
      return folderData();
    case "wait-no-room": {
      const gone = () => !Object.values(useRooms.getState().rooms).some((r) => r.name === arg);
      return (await waitUntil(gone, 30_000)) ? "ok" : `timeout: ${arg} is still in the list`;
    }
    case "hover-el":
    case "unhover-el": {
      const el = document.querySelector<HTMLElement>(arg);
      if (!el) return `not found: ${arg}`;
      // React's onMouseEnter/onMouseLeave come from mouseover/mouseout.
      el.dispatchEvent(new MouseEvent(verb === "hover-el" ? "mouseover" : "mouseout", { bubbles: true, relatedTarget: document.body }));
      return "ok";
    }
    case "wait-text-in": {
      const at = arg.lastIndexOf("|");
      const [sel, text] = [arg.slice(0, at), arg.slice(at + 1)];
      const ok = await waitUntil(() => [...document.querySelectorAll(sel)].some((el) => el.textContent?.includes(text)), 30_000);
      return ok ? "ok" : `timeout: ${sel} doesn't say "${text}" (${document.querySelector(sel)?.textContent?.slice(0, 80) ?? "not there"})`;
    }
    case "wait-tooltip": {
      const ok = await waitUntil(() => [...document.querySelectorAll("[role='tooltip']")].some((t) => t.textContent?.includes(arg)), 5000);
      return ok ? "ok" : `timeout: no tooltip "${arg}"`;
    }
    case "new-room": {
      const id = await createRoom({ name: arg, meta: { kind: "group", icon: "users" }, invite: [] });
      return (await waitUntil(() => Boolean(useRooms.getState().rooms[id]), 20_000)) ? "ok" : `timeout: ${arg} isn't in the list`;
    }
    default:
      return null;
  }
}
