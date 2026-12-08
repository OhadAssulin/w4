import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJsonReply, runJson, strictSchema } from "../src/structured";
import { ActionItemsSchema } from "../src/prompts/action-items";
import type { AiConnection } from "../src/types";
import { chatStream, fakeFetch, signal } from "./helpers";

const conn: AiConnection = { kind: "litellm", baseUrl: "https://proxy.example", key: "k" };
const base = { model: "m", vendor: "gpt" as const, system: "s", maxTokens: 50, messages: [{ role: "user" as const, content: "go" }] };

describe("strictSchema", () => {
  it("gives every object additionalProperties: false and all its properties required", () => {
    const schema = strictSchema(ActionItemsSchema);
    type Node = { properties: Record<string, Node>; items: Node; required: string[]; additionalProperties: boolean };
    const item = (schema as unknown as Node).properties.items!.items;
    expect(schema.additionalProperties).toBe(false);
    expect(item.required).toEqual(["what", "who", "due", "ref"]);
    expect(item.additionalProperties).toBe(false);
    expect(item.properties.who).toEqual({ type: ["string", "null"] });
  });
  it("drops keywords strict mode rejects, but keeps a field named like one", () => {
    const schema = strictSchema(z.object({ format: z.string().min(1).max(9), n: z.number().int().min(0) }));
    expect(schema.$schema).toBeUndefined();
    expect(schema.properties).toEqual({ format: { type: "string" }, n: { type: "integer" } });
  });
  it("refuses optional fields (use nullable)", () => {
    expect(() => strictSchema(z.object({ a: z.string().optional() }))).toThrow(/optional a/);
  });
});

describe("parseJsonReply", () => {
  it.each([
    ['{"a":1}', { a: 1 }],
    ['```json\n{"a":1}\n```', { a: 1 }],
    ['Here you go: {"a":1} hope it helps', { a: 1 }],
  ])("%j", (text, value) => expect(parseJsonReply(text)).toEqual(value));
  it("is undefined when there's no JSON", () => {
    expect(parseJsonReply("sorry")).toBeUndefined();
    expect(parseJsonReply("{broken")).toBeUndefined();
  });
});

describe("runJson", () => {
  const schema = z.object({ from: z.string(), text: z.string() });

  it("returns the validated value", async () => {
    const { fetch, requests } = fakeFetch([chatStream('{"from":"Hebrew","text":"hi"}')]);
    expect(await runJson(conn, base, "translation", schema, { fetch, signal: signal() })).toEqual({ from: "Hebrew", text: "hi" });
    expect((requests[0]!.body.response_format as { json_schema: { name: string } }).json_schema.name).toBe("translation");
  });
  it("repairs once: sends the bad reply and what was wrong", async () => {
    const { fetch, requests } = fakeFetch([chatStream('{"from":"Hebrew"}'), chatStream('{"from":"Hebrew","text":"hi"}')]);
    expect(await runJson(conn, base, "translation", schema, { fetch, signal: signal() })).toEqual({ from: "Hebrew", text: "hi" });
    const messages = requests[1]!.body.messages as { role: string; content: string }[];
    expect(messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(messages[2]!.content).toBe('{"from":"Hebrew"}');
    expect(messages[3]!.content).toMatch(/text/);
  });
  it("fails with bad-output after the repair fails too", async () => {
    const { fetch } = fakeFetch([chatStream("nope"), chatStream("still nope")]);
    await expect(runJson(conn, base, "t", schema, { fetch, signal: signal() })).rejects.toMatchObject({ code: "bad-output" });
  });
});
