// w4.convert.request: "Convert to inline UI" on one of the agent's messages.
// The SDK checks the message is the agent's own (and recent enough to find),
// then hands it to the agent's onConvert handlers.
import { ConvertRequest } from "@w4/events";
import type { AgentCore } from "../core.js";
import { ConvertContext } from "../context.js";
import { RoomHandle } from "../room/handle.js";
import type { RawEvent } from "../matrix/history.js";

export type ConvertHandler = (ctx: ConvertContext) => unknown | Promise<unknown>;

export interface ConvertDeps {
  core: AgentCore;
  handlers: ConvertHandler[];
}

const MAX_REQUEST_AGE_MS = 2 * 60_000;
/** How far back the message may be. */
const LOOKBACK = 100;

export async function handleConvert(deps: ConvertDeps, roomId: string, ev: RawEvent): Promise<void> {
  const { core } = deps;
  const parsed = ConvertRequest.safeParse(ev.content);
  if (!parsed.success || parsed.data.agent !== core.userId) return;
  if (Date.now() - ev.origin_server_ts > MAX_REQUEST_AGE_MS) return;
  const handle = new RoomHandle(core, roomId);
  if (!deps.handlers.length) {
    await handle.reply(`${core.displayName} can't turn messages into a UI.`, { notice: true });
    return;
  }
  const history = await handle.history(LOOKBACK);
  const target = history.find((h) => h.eventId === parsed.data.target);
  if (!target?.isMe || target.kind === "app") {
    await handle.reply("I can only turn my own recent messages into a UI.", { notice: true });
    return;
  }
  const [info, sender] = await Promise.all([core.rooms.info(roomId), core.rooms.member(roomId, ev.sender)]);
  core.log.info("convert to UI", { room: roomId, target: target.eventId });
  const ctx = new ConvertContext(core, info, sender, parsed.data, target);
  for (const h of deps.handlers) await h(ctx);
}
