// w4_submit: someone sent what they filled in inside an app. The SDK saves it in
// the app's shared state first (submissions[userId], clearing their last result)
// and answers the app at once; then the agent's onSubmit handlers get it. Agents
// with none get it through onAppCall instead, as a call named w4_submit that the
// app already has its answer to.
import { SubmitArgs, type AppCall, type Submission, type ToolResult } from "@w4/events";
import type { AgentCore } from "../core.js";
import { AppCallContext, SubmitContext } from "../context.js";
import { putPersonal } from "../apps/personal.js";
import type { RoomHandle } from "../room/handle.js";
import type { AppStateSnapshot, Member, RoomInfo } from "../types.js";
import type { AppCallHandler } from "./app-calls.js";

export type SubmitHandler = (ctx: SubmitContext) => unknown | Promise<unknown>;

export interface SubmitDeps {
  core: AgentCore;
  submitHandlers: SubmitHandler[];
  appCallHandlers: AppCallHandler[];
  runDetached: (key: string, fn: () => Promise<void>) => void;
}

const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });
const refused = (out: unknown) => Boolean(out && typeof out === "object" && (out as ToolResult).isError);

/** Pure: what the app's state keeps for this submission. */
export function submissionOf(args: SubmitArgs, at = Date.now()): Submission {
  return { values: args.values, ...(args.form ? { form: args.form } : {}), ...(args.summary ? { summary: args.summary } : {}), at };
}

async function deliver(deps: SubmitDeps, info: RoomInfo, sender: Member, call: AppCall, submission: Submission, app: AppStateSnapshot | null): Promise<void> {
  if (deps.submitHandlers.length) {
    const ctx = new SubmitContext(deps.core, info, sender, call, submission, app);
    for (const handler of deps.submitHandlers) await handler(ctx);
    return;
  }
  const ctx = new AppCallContext(deps.core, info, sender, call, app, async () => undefined);
  await ctx.respond(undefined);
  // The first handler that doesn't refuse it has it.
  for (const handler of deps.appCallHandlers) if (!refused(await handler(ctx))) return;
}

export async function handleSubmit(deps: SubmitDeps, handle: RoomHandle, info: RoomInfo, sender: Member, call: AppCall, respond: (r: ToolResult) => Promise<void>): Promise<void> {
  const args = SubmitArgs.safeParse(call.arguments);
  if (!args.success) {
    await respond(fail(`w4_submit expects { values: { id: text, number, true/false or a list of ids }, summary?, form? }: ${args.error.issues[0]?.message ?? "invalid"}`));
    return;
  }
  const submission = submissionOf(args.data);
  let app: AppStateSnapshot | null;
  try {
    app = await putPersonal(deps.core, handle, call.appEventId, sender.userId, { submissions: submission, results: null }, `${sender.displayName} sent their answers`);
  } catch (err) {
    await respond(fail(`Not sent: ${(err as Error).message}`));
    return;
  }
  await respond({
    content: [{ type: "text", text: `Sent to ${deps.core.displayName}.` }],
    ...(app ? { structuredContent: { state: app.state, version: app.version, caller: { userId: sender.userId, displayName: sender.displayName } } } : {}),
  });
  deps.runDetached(`submit:${info.id}`, () => deliver(deps, info, sender, call, submission, app));
}
