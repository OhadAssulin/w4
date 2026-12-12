// Harness steps for groups and their backgrounds:
//   wait-member:<room name>=join|invite   until you're in that conversation (joined), or invited to it
//   wait-open:<room name>                 until that conversation is the one showing
//   wait-privacy:<key>=<json>             until w4.privacy has that setting (e.g. contactsAddToGroups=false)
import { W4 } from "@w4/events";
import { readAccountData } from "@/core/continuity/account-data";
import { mx } from "@/core/matrix/client";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { waitUntil } from "./dom";

const named = (name: string) => Object.values(useRooms.getState().rooms).find((r) => r.name.toLowerCase() === name.toLowerCase());

export async function groupStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "wait-member": {
      const at = arg.lastIndexOf("=");
      const [name, membership] = [arg.slice(0, at), arg.slice(at + 1)];
      const ok = await waitUntil(() => named(name)?.membership === membership, 60_000);
      return ok ? "ok" : `timeout: ${name} is ${named(name)?.membership ?? "not there"}`;
    }
    case "wait-open": {
      const ok = await waitUntil(() => {
        const view = useUi.getState().view;
        return view.type === "room" && view.roomId === named(arg)?.roomId;
      }, 20_000);
      const view = useUi.getState().view;
      return ok ? "ok" : `timeout: showing ${view.type === "room" ? (useRooms.getState().rooms[view.roomId]?.name ?? view.roomId) : view.type}`;
    }
    case "wait-privacy": {
      const [key = "", value = ""] = arg.split("=");
      const saved = () => (readAccountData(mx(), W4.PRIVACY) ?? {}) as Record<string, unknown>;
      const ok = await waitUntil(() => JSON.stringify(saved()[key]) === value, 30_000);
      return ok ? "ok" : `timeout: ${key} is ${JSON.stringify(saved()[key])}`;
    }
    default:
      return null;
  }
}
