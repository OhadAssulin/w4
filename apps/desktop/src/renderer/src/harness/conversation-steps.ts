// Harness steps for Settings → Conversations (w4.conversations account data):
//   conv-prefs                 your settings as your account data has them (JSON), or null
//   wait-conv-clock            until auto-delete's clock has started (the first live sync starts it)
//   wait-conv:<key>=<json>     until that setting is saved so (e.g. autoPin=true)
//   auto-delete-in:<days>      auto-delete as if it were that many days from now: "ok (<names deleted>)",
//                              then " · closed: <titles>" for the websites (and app:<titles>) it closed
import { W4 } from "@w4/events";
import { readAccountData } from "@/core/continuity/account-data";
import { runAutoDelete } from "@/core/matrix/auto-delete";
import { mx } from "@/core/matrix/client";
import { DAY_MS } from "@/core/quiet-rooms";
import { useRooms } from "@/stores/rooms";
import { waitUntil } from "./dom";

const saved = () => (readAccountData(mx(), W4.CONVERSATIONS) ?? null) as Record<string, unknown> | null;

export async function conversationStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "conv-prefs":
      return JSON.stringify(saved());
    case "wait-conv-clock": {
      const ok = await waitUntil(() => typeof saved()?.deleteSince === "number", 60_000);
      return ok ? `ok (${JSON.stringify(saved())})` : `timeout: ${JSON.stringify(saved())}`;
    }
    case "wait-conv": {
      const [key = "", value = ""] = arg.split("=");
      const ok = await waitUntil(() => JSON.stringify(saved()?.[key]) === value, 30_000);
      return ok ? "ok" : `timeout: ${key} is ${JSON.stringify(saved()?.[key])}`;
    }
    case "auto-delete-in": {
      const names = useRooms.getState().rooms;
      const { rooms, sites, apps } = await runAutoDelete(Date.now() + Number(arg) * DAY_MS);
      const closed = [...sites, ...apps.map((t) => `app:${t}`)];
      return `ok (${rooms.map((id) => names[id]?.name ?? id).join("+") || "none"})${closed.length ? ` · closed: ${closed.join("+")}` : ""}`;
    }
    default:
      return null;
  }
}
