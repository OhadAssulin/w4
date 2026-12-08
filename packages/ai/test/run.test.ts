import { describe, expect, it } from "vitest";
import { runTask } from "../src/run";
import { featureOf, TaskSchema, type AiTask } from "../src/tasks";
import type { AiConnection, CatalogModel } from "../src/types";
import { chatStream, fakeFetch, signal, type Recorded } from "./helpers";

const conn: AiConnection = { kind: "litellm", baseUrl: "https://proxy.example", key: "k" };
const sonnet: CatalogModel = { vendor: "claude", family: "sonnet", version: "5.5", id: "bedrock-claude-sonnet-5-5", window: 1_000_000 };
const userText = (r: Recorded) => {
  const m = (r.body.messages as { role: string; content: unknown }[]).filter((x) => x.role === "user").at(-1)!;
  return typeof m.content === "string" ? m.content : (m.content as { text: string }[])[0]!.text;
};
const lines = (n: number, size = 50) => Array.from({ length: n }, (_, i) => `[${i + 1}] Tue 2026-12-02 10:00 Dana: ${"x".repeat(size)}`);

describe("runTask", () => {
  it("summarizes a short conversation in one streamed pass", async () => {
    const { fetch, requests } = fakeFetch([chatStream("Overview [1].")]);
    const deltas: string[] = [];
    const task: AiTask = { kind: "summarize-conversation", room: "Trip", thread: null, count: 3, lines: lines(3), previous: null };
    const result = await runTask(task, { conn, model: sonnet, fetch, signal: signal(), onDelta: (d) => deltas.push(d) });
    expect(result).toEqual({ type: "text", text: "Overview [1]." });
    expect(deltas.join("")).toBe("Overview [1].");
    expect(requests).toHaveLength(1);
    expect(requests[0]!.body.model).toBe("bedrock-claude-sonnet-5-5");
  });

  it("map-reduces a conversation that doesn't fit: notes on each part, then one summary, with progress", async () => {
    const small: CatalogModel = { ...sonnet, window: 20_000 };
    const many = lines(300, 400); // ~31k tokens, over 60% of 20k
    const replies = Array.from({ length: 10 }, (_, i) => chatStream(`notes ${i}`));
    const { fetch, requests } = fakeFetch(replies);
    const progress: string[] = [];
    const deltas: string[] = [];
    const task: AiTask = { kind: "summarize-conversation", room: "Trip", thread: null, count: 300, lines: many, previous: null };
    await runTask(task, { conn, model: small, fetch, signal: signal(), onProgress: (d, of) => progress.push(`${d}/${of}`), onDelta: (d) => deltas.push(d) });
    const parts = requests.length - 1;
    expect(parts).toBeGreaterThan(1);
    expect(progress[0]).toBe(`0/${parts}`);
    expect(progress.at(-1)).toBe(`${parts}/${parts}`);
    expect(userText(requests[0]!)).toMatch(/part \d of \d/);
    expect(userText(requests.at(-1)!)).toMatch(/notes on consecutive parts/);
    // Only the final step streams to the card.
    expect(deltas.join("")).toMatch(/^notes \d$/);
  });

  it("catch-up keeps what's for you in the notes", async () => {
    const { fetch, requests } = fakeFetch(Array.from({ length: 10 }, () => chatStream("n")));
    const task: AiTask = { kind: "catch-up", room: "Trip", me: "Ohad", count: 300, lines: lines(300, 400) };
    await runTask(task, { conn, model: { ...sonnet, window: 20_000 }, fetch, signal: signal() });
    expect(userText(requests[0]!)).toMatch(/mentions Ohad \(@Ohad\)/);
    expect(userText(requests.at(-1)!)).toMatch(/\*\*For you\*\*/);
  });

  it("translates long text in parts and joins them", async () => {
    const text = `${"a".repeat(15_000)}\n\n${"b".repeat(15_000)}`;
    const { fetch, requests } = fakeFetch([chatStream('{"from":"Hebrew","text":"A"}'), chatStream('{"from":"Hebrew","text":"B"}')]);
    const result = await runTask({ kind: "translate", text, target: "en", alternate: null }, { conn, model: sonnet, fetch, signal: signal() });
    expect(result).toEqual({ type: "json", value: { from: "Hebrew", text: "AB" } });
    expect(requests).toHaveLength(2);
  });

  it("returns reply options, or one written reply for an instruction", async () => {
    const options = JSON.stringify({ options: [{ label: "Yes", text: "Sure" }, { label: "No", text: "Can't" }, { label: "Ask", text: "When?" }] });
    const { fetch } = fakeFetch([chatStream(options), chatStream("Yes, but 5pm?")]);
    const base = { kind: "draft-reply" as const, room: "Trip", group: false, me: "Ohad", lines: lines(2), replyTo: null, examples: ["ok 👍"] };
    const ctx = { conn, model: sonnet, fetch, signal: signal() };
    expect(await runTask({ ...base, instruction: null }, ctx)).toMatchObject({ type: "json", value: { options: [{ label: "Yes" }, { label: "No" }, { label: "Ask" }] } });
    expect(await runTask({ ...base, instruction: "say yes but 5pm" }, ctx)).toEqual({ type: "text", text: "Yes, but 5pm?" });
  });

  it("cleans a rewrite and gives GPT room to think", async () => {
    const { fetch, requests } = fakeFetch([chatStream('"Hi Dana!"')]);
    const gpt: CatalogModel = { vendor: "gpt", family: "sol", version: "6.2", id: "openai-gpt-6-2-sol", window: 922_000 };
    const result = await runTask({ kind: "rewrite", text: "hi dana", style: "friendlier", instruction: null, target: null, group: false }, { conn, model: gpt, fetch, signal: signal() });
    expect(result).toEqual({ type: "text", text: "Hi Dana!" });
    expect(requests[0]!.body.max_tokens as number).toBeGreaterThan(4096);
  });

  it("drops unusable action items", async () => {
    const reply = JSON.stringify({ items: [{ what: "", who: null, due: null, ref: 1 }, { what: "Book", who: "Dana", due: "2026-12-12", ref: 2 }], events: [] });
    const { fetch } = fakeFetch([chatStream(reply)]);
    const result = await runTask({ kind: "action-items", room: "Trip", lines: lines(2), now: "2026-12-08T12:00", timeZone: "Asia/Jerusalem" }, { conn, model: sonnet, fetch, signal: signal() });
    expect(result).toEqual({ type: "json", value: { items: [{ what: "Book", who: "Dana", due: "2026-12-12", ref: 2 }], events: [] } });
  });

  it("continues a card's chat for a follow-up", async () => {
    const { fetch, requests } = fakeFetch([chatStream("Dana meant the deploy freeze.")]);
    const task: AiTask = {
      kind: "explain", text: "the freeze", language: "en",
      context: { kind: "messages", room: "Ops", sender: "Dana", lines: lines(3) },
      followUp: { answer: "It's a pause on deploys.", turns: [{ role: "user", content: "What did Dana mean?" }] },
    };
    await runTask(task, { conn, model: sonnet, fetch, signal: signal() });
    const roles = (requests[0]!.body.messages as { role: string }[]).map((m) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "user"]);
    expect(userText(requests[0]!)).toBe("What did Dana mean?");
  });
});

describe("tasks", () => {
  it("maps each task to its feature switch", () => {
    expect(featureOf({ kind: "summarize-text" })).toBe("summaries");
    expect(featureOf({ kind: "summarize-conversation" })).toBe("summaries");
    expect(featureOf({ kind: "catch-up" })).toBe("catch-up");
    expect(featureOf({ kind: "draft-reply" })).toBe("draft-reply");
  });
  it("enforces the caps", () => {
    const ok = { kind: "summarize-text", text: "x", source: { kind: "page", title: "T", url: "https://a" }, truncated: false };
    expect(TaskSchema.safeParse(ok).success).toBe(true);
    expect(TaskSchema.safeParse({ ...ok, text: "x".repeat(200_001) }).success).toBe(false);
    const huge = { kind: "catch-up", room: "R", me: "M", count: 1, lines: Array.from({ length: 30 }, () => "y".repeat(150_000)) };
    expect(TaskSchema.safeParse(huge).success).toBe(false);
    expect(TaskSchema.safeParse({ kind: "nope" }).success).toBe(false);
  });
});
