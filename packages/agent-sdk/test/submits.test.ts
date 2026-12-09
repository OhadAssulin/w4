import { describe, expect, it } from "vitest";
import { HOST_TOOLS, type AppCall, type ToolResult } from "@w4/events";
import type { AgentCore } from "../src/core.js";
import { SubmitContext } from "../src/context.js";
import { withPersonal } from "../src/apps/personal.js";
import { handleSubmit, type SubmitHandler } from "../src/dispatch/submits.js";
import type { AppCallHandler } from "../src/dispatch/app-calls.js";
import type { RoomHandle } from "../src/room/handle.js";
import type { AppStateSnapshot, Member, RoomInfo } from "../src/types.js";

const ben: Member = { userId: "@ben:w4", displayName: "Ben", isAgent: false } as Member;
const info = { id: "!r", name: "Chat", members: [ben] } as unknown as RoomInfo;
const core = { displayName: "Maya", userId: "@agent-maya:w4", apps: { withLock: (_id: string, fn: () => Promise<unknown>) => fn() } } as unknown as AgentCore;

function fakeApp(state: Record<string, unknown>) {
  const app = { snap: { appEventId: "$app", roomId: "!r", version: 3, state, updatedAt: 0 } as AppStateSnapshot, sent: [] as { state: Record<string, unknown>; description?: string }[] };
  const handle = {
    getAppState: async () => app.snap,
    broadcast: async (s: AppStateSnapshot, description?: string) => {
      app.sent.push({ state: s.state, description });
      app.snap = s;
    },
  };
  return { app, handle: handle as unknown as RoomHandle, methods: handle };
}

const call = (args: Record<string, unknown>): AppCall => ({ appEventId: "$app", callId: "c1", agent: core.userId, name: HOST_TOOLS.SUBMIT, arguments: args });

async function submit(state: Record<string, unknown>, args: Record<string, unknown>, handlers: { submit?: SubmitHandler[]; appCall?: AppCallHandler[] } = {}) {
  const { app, handle } = fakeApp(state);
  const answers: ToolResult[] = [];
  let detached: Promise<void> = Promise.resolve();
  const deps = { core, submitHandlers: handlers.submit ?? [], appCallHandlers: handlers.appCall ?? [], runDetached: (_k: string, fn: () => Promise<void>) => void (detached = fn()) };
  await handleSubmit(deps, handle, info, ben, call(args), async (r) => void answers.push(r));
  await detached;
  return { app, answers };
}

describe("withPersonal", () => {
  it("replaces one person's entry whole and removes it with null", () => {
    const state = { submissions: { "@ben:w4": { values: { a: 1, b: 2 } }, "@dana:w4": { values: { a: 3 } } }, results: { "@ben:w4": { title: "Old" } }, other: 1 };
    const next = withPersonal(state, "@ben:w4", { submissions: { values: { a: 9 } }, results: null });
    expect(next.submissions).toEqual({ "@ben:w4": { values: { a: 9 } }, "@dana:w4": { values: { a: 3 } } });
    expect(next.results).toEqual({});
    expect(next.other).toBe(1);
    expect(state.submissions["@ben:w4"].values).toEqual({ a: 1, b: 2 });
  });
});

describe("w4_submit", () => {
  it("saves the answers for everyone, clears their last result, answers the app, then hands them to the agent", async () => {
    const seen: SubmitContext[] = [];
    const before = { questions: [], submissions: { "@ben:w4": { values: { old: "x" }, at: 1 } }, results: { "@ben:w4": { title: "Old" } } };
    const { app, answers } = await submit(before, { values: { traits: ["calm"], deliver: "chat" }, summary: "Traits: Calm" }, { submit: [(ctx) => void seen.push(ctx)] });
    expect(app.sent).toHaveLength(1);
    expect(app.sent[0]!.description).toBe("Ben sent their answers");
    const saved = (app.snap.state.submissions as Record<string, { values: unknown; summary: string }>)["@ben:w4"]!;
    expect(saved.values).toEqual({ traits: ["calm"], deliver: "chat" });
    expect(saved.summary).toBe("Traits: Calm");
    expect(app.snap.state.results).toEqual({});
    expect(answers[0]!.content[0]).toEqual({ type: "text", text: "Sent to Maya." });
    expect(answers[0]!.structuredContent).toMatchObject({ version: 4, caller: { userId: "@ben:w4" } });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.values).toEqual({ traits: ["calm"], deliver: "chat" });
    expect(seen[0]!.summary).toBe("Traits: Calm");
    expect(seen[0]!.app?.version).toBe(4);
  });

  it("refuses answers that don't fit, without saving or telling the agent", async () => {
    const seen: unknown[] = [];
    const { app, answers } = await submit({}, { values: { nested: { a: 1 } } }, { submit: [(ctx) => void seen.push(ctx)] });
    expect(answers[0]!.isError).toBe(true);
    expect(answers[0]!.content[0]).toMatchObject({ text: expect.stringContaining("w4_submit expects") });
    expect(app.sent).toHaveLength(0);
    expect(seen).toHaveLength(0);
  });

  it("goes to onAppCall when the agent has no onSubmit, to the first handler that takes it", async () => {
    const got: string[] = [];
    const refuse: AppCallHandler = (ctx) => (got.push(`refused ${ctx.name}`), { content: [{ type: "text", text: "no" }], isError: true });
    const take: AppCallHandler = (ctx) => void got.push(`took ${ctx.name} ${JSON.stringify(ctx.arguments.values)} answered=${ctx.hasResponded}`);
    const never: AppCallHandler = () => void got.push("never");
    const { answers } = await submit({}, { values: { a: "yes" } }, { appCall: [refuse, take, never] });
    expect(answers).toHaveLength(1);
    expect(got).toEqual(['refused w4_submit', 'took w4_submit {"a":"yes"} answered=true']);
  });
});

describe("SubmitContext", () => {
  function context() {
    const { app, methods } = fakeApp({ submissions: { "@ben:w4": { values: {}, at: 1 } }, results: {} });
    const ctx = new SubmitContext(core, info, ben, call({ values: {} }), { values: { a: "b" }, at: 1 }, app.snap);
    const replies: string[] = [];
    Object.assign(ctx, methods, { reply: async (text: string) => (replies.push(text), "$reply") });
    return { ctx, app, replies };
  }

  it("answers in the app, in the sender's copy", async () => {
    const { ctx, app } = context();
    await ctx.answerInApp({ title: "Curious", items: [{ label: "Openness", score: 80 }] });
    expect((app.snap.state.results as Record<string, unknown>)["@ben:w4"]).toMatchObject({ title: "Curious", items: [{ label: "Openness", score: 80 }] });
    expect(app.sent[0]!.description).toBe("Answered Ben");
    await expect(ctx.answerInApp({ items: [{ label: "x", score: 400 }] })).rejects.toThrow();
  });

  it("answers in the chat and tells the app so, replacing an earlier answer there", async () => {
    const { ctx, app, replies } = context();
    await ctx.answerInApp({ title: "Curious" });
    expect(await ctx.answerInChat("You're curious.")).toBe("$reply");
    expect(replies).toEqual(["You're curious."]);
    const mine = (app.snap.state.results as Record<string, Record<string, unknown>>)["@ben:w4"]!;
    expect(mine.inChat).toBe(true);
    expect(mine.title).toBeUndefined();
  });
});
