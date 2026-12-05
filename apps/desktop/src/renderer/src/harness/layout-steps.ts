// Harness steps for room layouts:
//   room-layout:<room name>             what the room's layout is: its areas, and whether you may edit it
//   wait-layout:<room name>=<kinds>     until its areas are those, in order (e.g. chat,website,chat)
//   wait-editor:<room name>=<yes|no>    until you may (or may not) change its layout
//   wait-hidden:<room name>=<kinds>     until the areas with their header hidden are those (e.g. website; "none")
//   drag-divider:<n>=<px>               drags the n-th divider between areas by px (right / down)
import { layoutAreas } from "@w4/events";
import { useRooms } from "@/stores/rooms";
import { waitUntil } from "./dom";

const roomNamed = (name: string) => Object.values(useRooms.getState().rooms).find((r) => r.name === name);

const hiddenOf = (name: string) => layoutAreas(roomNamed(name)?.layout).filter((a) => a.header === false).map((a) => a.kind).join(",") || "none";

function describe(name: string): string {
  const r = roomNamed(name);
  if (!r) return `no room ${name}`;
  const kinds = layoutAreas(r.layout).map((a) => a.kind).join(",") || "none";
  return `areas=${kinds} hidden=${hiddenOf(name)} edit=${r.canEditLayout ? "yes" : "no"} grant=${r.canGrantLayout ? "yes" : "no"} editors=${r.layoutEditors.length}`;
}

export async function layoutStep(verb: string, arg: string): Promise<string | null> {
  const at = arg.lastIndexOf("=");
  const [name, want] = at < 0 ? [arg, ""] : [arg.slice(0, at), arg.slice(at + 1)];
  switch (verb) {
    case "room-layout":
      return describe(arg);
    case "wait-layout": {
      // An agent's app can take a minute or two to arrive.
      const ok = await waitUntil(() => layoutAreas(roomNamed(name)?.layout).map((a) => a.kind).join(",") === want, 180_000);
      return ok ? `ok (${describe(name)})` : `timeout: ${describe(name)}`;
    }
    case "wait-hidden": {
      const ok = await waitUntil(() => hiddenOf(name) === want, 180_000);
      return ok ? `ok (${describe(name)})` : `timeout: ${describe(name)}`;
    }
    case "wait-editor": {
      const ok = await waitUntil(() => Boolean(roomNamed(name)?.canEditLayout) === (want === "yes"), 60_000);
      return ok ? `ok (${describe(name)})` : `timeout: ${describe(name)}`;
    }
    case "drag-divider": {
      const el = [...document.querySelectorAll<HTMLElement>("[role='separator'][aria-label='Resize areas']")][Number(name) - 1];
      if (!el) return `not found: divider ${name}`;
      const r = el.getBoundingClientRect();
      const row = el.getAttribute("aria-orientation") === "vertical";
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const by = Number(want) || 0;
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: x, clientY: y }));
      await new Promise((res) => setTimeout(res, 50));
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: row ? x + by : x, clientY: row ? y : y + by }));
      await new Promise((res) => setTimeout(res, 50));
      window.dispatchEvent(new MouseEvent("mouseup", {}));
      return "ok";
    }
    default:
      return null;
  }
}
