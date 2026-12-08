// Real models, opt-in (`pnpm --filter @w4/ai test:live`): one Claude and one GPT through this Mac's LiteLLM,
// using Claude Code's settings. The token is read here and sent only to that proxy; it's never printed.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { catalogFromLiteLlm, resolveChoice } from "../src/catalog";
import { runTask } from "../src/run";
import type { AiConnection, CatalogModel } from "../src/types";

const LIVE = process.env.W4_AI_LIVE === "1";

function deviceConnection(): AiConnection {
  const env = JSON.parse(readFileSync(join(homedir(), ".claude", "settings.json"), "utf8")).env ?? {};
  return { kind: "litellm", baseUrl: String(env.ANTHROPIC_BASE_URL ?? "").replace(/\/+$/, ""), key: String(env.ANTHROPIC_AUTH_TOKEN ?? "") };
}

describe.skipIf(!LIVE)("live: this Mac's LiteLLM", () => {
  const conn = LIVE ? deviceConnection() : ({} as AiConnection);
  let catalog: CatalogModel[] = [];
  const pick = (vendor: "claude" | "gpt", family: "haiku" | "astra") => resolveChoice(catalog, { vendor, family, version: "latest" })!.model;
  const ctx = (model: CatalogModel) => ({ conn, model, fetch: (u: string, i: RequestInit) => fetch(u, i), signal: AbortSignal.timeout(90_000) });

  it("lists the catalog", async () => {
    const res = await fetch(`${conn.baseUrl}/v1/model/info`, { headers: { authorization: `Bearer ${conn.key}` } });
    expect(res.status).toBe(200);
    catalog = catalogFromLiteLlm(await res.json());
    expect(catalog.length).toBeGreaterThan(10);
  }, 30_000);

  for (const [vendor, family] of [["claude", "haiku"], ["gpt", "astra"]] as const) {
    it(`${vendor} ${family}: streams a summary with citations`, async () => {
      const deltas: string[] = [];
      const lines = ["[1] Tue 2026-12-01 10:00 Dana: Let's book the museum venue for Friday.", "[2] Tue 2026-12-01 10:02 Avi: Agreed, I'll send the invites."];
      const result = await runTask(
        { kind: "summarize-conversation", room: "Trip", thread: null, count: 2, lines, previous: null },
        { ...ctx(pick(vendor, family)), onDelta: (d) => deltas.push(d) },
      );
      expect(result.type).toBe("text");
      expect(deltas.length).toBeGreaterThan(1);
      expect(result.type === "text" && result.text).toMatch(/\[[12]\]/);
    }, 120_000);

    it(`${vendor} ${family}: structured action items, with Friday resolved from the line's date`, async () => {
      const lines = ["[1] Tue 2026-12-01 10:00 Dana: Avi, can you book the venue by Friday?", "[2] Tue 2026-12-01 10:05 Avi: Sure."];
      const result = await runTask(
        { kind: "action-items", room: "Trip", lines, now: "2026-12-08T12:00", timeZone: "Asia/Jerusalem" },
        ctx(pick(vendor, family)),
      );
      expect(result.type).toBe("json");
      const value = result.type === "json" ? (result.value as { items: { who: string | null; due: string | null }[] }) : null;
      expect(value?.items[0]?.who).toMatch(/Avi/);
      expect(value?.items[0]?.due).toMatch(/^2026-12-04/);
    }, 120_000);

    it(`${vendor} ${family}: translates Hebrew`, async () => {
      const result = await runTask({ kind: "translate", text: "נפגשים ביום שישי ב-10 ליד המוזיאון", target: "en", alternate: null }, ctx(pick(vendor, family)));
      expect(result).toMatchObject({ type: "json", value: { from: expect.stringMatching(/Hebrew/) } });
    }, 120_000);
  }
});
