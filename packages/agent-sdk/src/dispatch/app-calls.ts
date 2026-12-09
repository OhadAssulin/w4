// w4.app.call handling. Host tools (shared state) are answered by the SDK;
// everything else goes to the agent's onAppCall handlers.
import { AppCall, HOST_TOOLS, StateUpdateArgs, W4, type ToolResult } from "@w4/events";
import type { AgentCore } from "../core.js";
import { AppCallContext, StateChangeContext, type AppCallResult } from "../context.js";
import { RoomHandle } from "../room/handle.js";
import { nextSnapshot } from "../apps/store.js";
import type { AppStateSnapshot, Member, RoomInfo } from "../types.js";
import type { RawEvent } from "../matrix/history.js";
import { handleSubmit, type SubmitHandler } from "./submits.js";

export type AppCallHandler = (ctx: AppCallContext) => AppCallResult | Promise<AppCallResult>;
export type StateChangeHandler = (ctx: StateChangeContext) => unknown | Promise<unknown>;

export function errorResult(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

export interface AppCallDeps {
  core: AgentCore;
  appCallHandlers: AppCallHandler[];
  stateHandlers: StateChangeHandler[];
  submitHandlers: SubmitHandler[];
  /** Run slow work (agent handlers) outside the per-room call lane. */
  runDetached: (key: string, fn: () => Promise<void>) => void;
  onError: (err: unknown, where: string) => void;
}

const MAX_CALL_AGE_MS = 2 * 60_000;

async function applyStateUpdate(
  handle: RoomHandle,
  core: AgentCore,
  call: AppCall,
  sender: Member,
): Promise<{ result: ToolResult; snapshot?: AppStateSnapshot; patch?: Record<string, unknown>; description?: string }> {
  const args = StateUpdateArgs.safeParse(call.arguments);
  if (!args.success) return { result: errorResult("w4_state_update expects { patch: object, description?: string }") };
  return core.apps.withLock(call.appEventId, async () => {
    const current = await core.apps.get(handle.roomId, call.appEventId);
    if (!current) return { result: errorResult("This app is not managed by this agent.") };
    let next: AppStateSnapshot;
    try {
      next = nextSnapshot(current, args.data.patch, { me: sender.userId });
    } catch (err) {
      return { result: errorResult((err as Error).message) };
    }
    const description = args.data.description ?? `${sender.displayName} updated the app`;
    await handle.broadcast(next, description);
    return {
      result: {
        content: [{ type: "text", text: "Saved" }],
        structuredContent: { state: next.state, version: next.version, caller: { userId: sender.userId, displayName: sender.displayName } },
      },
      snapshot: next,
      patch: args.data.patch,
      description: args.data.description,
    };
  });
}

async function readState(core: AgentCore, roomId: string, call: AppCall, sender: Member): Promise<ToolResult> {
  const snap = await core.apps.get(roomId, call.appEventId);
  if (!snap) return errorResult("This app is not managed by this agent.");
  return {
    content: [{ type: "text", text: JSON.stringify(snap.state).slice(0, 2000) }],
    structuredContent: { state: snap.state, version: snap.version, caller: { userId: sender.userId, displayName: sender.displayName } },
  };
}

function delegate(deps: AppCallDeps, info: RoomInfo, sender: Member, call: AppCall, respond: (r: ToolResult) => Promise<void>): void {
  const { core } = deps;
  deps.runDetached(`ask:${info.id}`, async () => {
    const app = await core.apps.get(info.id, call.appEventId).catch(() => null);
    const ctx = new AppCallContext(core, info, sender, call, app, respond);
    if (!deps.appCallHandlers.length) {
      await ctx.respond(errorResult(`${core.displayName} doesn't handle "${call.name}".`));
      return;
    }
    // Callers wait on the result; acknowledge slow handlers so the app stays responsive.
    const ackAfter = call.name === HOST_TOOLS.ASK_AGENT ? 2_500 : 20_000;
    const ack = setTimeout(() => void ctx.respond({ content: [{ type: "text", text: `${core.displayName} is working on it…` }] }), ackAfter);
    try {
      for (const handler of deps.appCallHandlers) {
        const out = await handler(ctx);
        if (ctx.hasResponded) break;
        if (out !== undefined) {
          await ctx.respond(out);
          break;
        }
      }
      if (!ctx.hasResponded) await ctx.respond(errorResult(`${core.displayName} doesn't handle "${call.name}".`));
    } catch (err) {
      deps.onError(err, "onAppCall");
      if (!ctx.hasResponded) await ctx.respond(errorResult("Something went wrong handling this request."));
    } finally {
      clearTimeout(ack);
    }
  });
}

export async function handleAppCall(deps: AppCallDeps, roomId: string, ev: RawEvent): Promise<void> {
  const { core } = deps;
  const parsed = AppCall.safeParse(ev.content);
  if (!parsed.success) return;
  const call = parsed.data;
  if (call.agent !== core.userId) return;
  if (Date.now() - ev.origin_server_ts > MAX_CALL_AGE_MS) return;
  const info = await core.rooms.info(roomId);
  const sender = await core.rooms.member(roomId, ev.sender);
  const handle = new RoomHandle(core, roomId);
  const respond = async (result: ToolResult) => {
    await handle.sendEvent(W4.APP_RESULT, { appEventId: call.appEventId, callId: call.callId, result });
  };
  core.log.debug("app call", { room: roomId, tool: call.name, callId: call.callId });

  if (call.name === HOST_TOOLS.STATE_UPDATE) {
    const out = await applyStateUpdate(handle, core, call, sender);
    await respond(out.result);
    if (out.snapshot && out.patch && deps.stateHandlers.length) {
      const ctx = new StateChangeContext(core, info, sender, out.snapshot, out.patch, out.description);
      deps.runDetached(`state:${roomId}`, async () => {
        for (const h of deps.stateHandlers) await h(ctx);
      });
    }
    return;
  }
  if (call.name === HOST_TOOLS.STATE_GET) {
    await respond(await readState(core, roomId, call, sender));
    return;
  }
  if (call.name === HOST_TOOLS.SUBMIT) {
    await handleSubmit(deps, handle, info, sender, call, respond);
    return;
  }
  delegate(deps, info, sender, call, respond);
}
