import { describe, expect, it } from "vitest";
import {
  bareModel, catalogFromLiteLlm, catalogFromModelList, compareVersions, defaultChoice, groupCatalog, modelLabel, parseModel, resolveChoice,
} from "../src/catalog";

import info from "./fixtures/litellm-model-info.json";

describe("parseModel", () => {
  it.each([
    ["us.anthropic.claude-haiku-4-5-20251001-v1:0", "claude", "haiku", "4.5"],
    ["global.anthropic.claude-opus-5", "claude", "opus", "5"],
    ["global.anthropic.claude-opus-4-6-v1", "claude", "opus", "4.6"],
    ["bedrock/global.anthropic.claude-sonnet-5-5", "claude", "sonnet", "5.5"],
    ["global.anthropic.claude-sonnet-4-20250514-v1:0", "claude", "sonnet", "4"],
    ["global.anthropic.claude-fable-5-2", "claude", "fable", "5.2"],
    ["claude-sonnet-5-5-20261001", "claude", "sonnet", "5.5"],
    ["bedrock_mantle/openai.gpt-6.2-sol", "gpt", "sol", "6.2"],
    ["bedrock_mantle/openai.gpt-5.6-terra", "gpt", "terra", "5.6"],
    ["gpt-6-astra-2026-03-01", "gpt", "astra", "6"],
  ])("%s → %s %s %s", (id, vendor, family, version) => {
    expect(parseModel(id)).toEqual({ vendor, family, version });
  });

  it.each(["openai/openai.gpt-5.5", "bedrock/meta.llama4-maverick", "glm-4.6", "text-embedding-3-large", "claude-3-5-sonnet-20241022"])(
    "%s isn't a picker model",
    (id) => expect(parseModel(id)).toBeNull(),
  );

  it("strips stacked routing prefixes", () => {
    expect(bareModel("bedrock/converse/us.anthropic.claude-opus-4-8")).toBe("claude-opus-4-8");
  });
});

describe("compareVersions", () => {
  it("sorts newest first", () => {
    expect(["5.6", "6", "6.2", "6.1", "4.10", "4.9"].sort(compareVersions)).toEqual(["6.2", "6.1", "6", "5.6", "4.10", "4.9"]);
  });
});

describe("this Mac's LiteLLM catalog", () => {
  const catalog = catalogFromLiteLlm(info);
  const versions = (vendor: string, family: string) => catalog.filter((m) => m.vendor === vendor && m.family === family).map((m) => m.version);

  it("offers the families and versions plan 1 lists, newest first", () => {
    expect(versions("gpt", "sol")).toEqual(["6.2", "6.1", "6", "5.6"]);
    expect(versions("gpt", "astra")).toEqual(["6.2", "6"]);
    expect(versions("gpt", "luna")).toEqual(["6", "5.6"]);
    expect(versions("gpt", "terra")).toEqual(["5.6"]);
    expect(versions("claude", "opus")).toEqual(["5.5", "5", "4.8", "4.7", "4.6", "4.5"]);
    expect(versions("claude", "sonnet")).toEqual(["5.5", "5", "4.6", "4.5", "4"]);
    expect(versions("claude", "haiku")).toEqual(["5.5", "4.5"]);
    expect(versions("claude", "fable")).toEqual(["5.2", "5.1", "5"]);
  });

  it("dedupes an alias pair by keeping the larger window, and never picks a batch alias", () => {
    const astra6 = catalog.find((m) => m.family === "astra" && m.version === "6");
    expect(astra6).toMatchObject({ id: "openai-gpt-6-astra", window: 922_000 });
    expect(catalog.some((m) => m.id.includes("batch"))).toBe(false);
  });

  it("takes the version from the underlying model, not the alias", () => {
    const opus46 = catalog.find((m) => m.family === "opus" && m.version === "4.6");
    expect(["bedrock-claude-opus", "global.anthropic.claude-opus-4-6-v1"]).toContain(opus46?.id);
    expect(catalog.find((m) => m.family === "sonnet" && m.version === "5.5")?.id).toBe("bedrock-claude-sonnet-5-5");
  });

  it("groups for the picker: Claude first, Sonnet first", () => {
    const groups = groupCatalog(catalog);
    expect(groups.map((g) => g.vendor)).toEqual(["claude", "gpt"]);
    expect(groups[0]!.families.map((f) => f.family)).toEqual(["sonnet", "opus", "haiku", "fable"]);
    expect(groups[1]!.families.map((f) => f.family)).toEqual(["sol", "astra", "luna", "terra"]);
  });

  it("defaults to Claude Sonnet, newest", () => {
    const choice = defaultChoice(catalog);
    expect(choice).toEqual({ vendor: "claude", family: "sonnet", version: "latest" });
    expect(resolveChoice(catalog, choice!)?.model.version).toBe("5.5");
  });
});

describe("resolveChoice", () => {
  const catalog = catalogFromLiteLlm(info);
  it("keeps a pinned version that's served", () => {
    expect(resolveChoice(catalog, { vendor: "claude", family: "opus", version: "4.7" })).toMatchObject({ model: { version: "4.7" }, fallback: false });
  });
  it("falls back to the family's newest when a pinned version is gone, and says so", () => {
    expect(resolveChoice(catalog, { vendor: "gpt", family: "sol", version: "5.9" })).toMatchObject({ model: { version: "6.2" }, fallback: true });
  });
  it("is null for a family the connection doesn't serve", () => {
    const gptOnly = catalog.filter((m) => m.vendor === "gpt");
    expect(resolveChoice(gptOnly, { vendor: "claude", family: "sonnet", version: "latest" })).toBeNull();
    expect(defaultChoice(gptOnly)).toEqual({ vendor: "gpt", family: "sol", version: "latest" });
    expect(defaultChoice([])).toBeNull();
  });
});

describe("direct APIs' model lists", () => {
  it("OpenAI: keeps the undated alias, drops other models", () => {
    const list = { data: [{ id: "gpt-6.2-sol-2026-05-01" }, { id: "gpt-6.2-sol" }, { id: "gpt-4o" }, { id: "text-embedding-3-small" }, { id: "gpt-6-luna" }] };
    const catalog = catalogFromModelList(list, "gpt");
    expect(catalog.map((m) => [m.family, m.version, m.id])).toEqual([["sol", "6.2", "gpt-6.2-sol"], ["luna", "6", "gpt-6-luna"]]);
    expect(catalog[0]!.window).toBe(272_000);
  });
  it("Anthropic: windows from the built-in table", () => {
    const list = { data: [{ id: "claude-sonnet-5-5" }, { id: "claude-sonnet-5-5-20261001" }, { id: "claude-opus-4-1-20250805" }] };
    const catalog = catalogFromModelList(list, "claude");
    expect(catalog.map((m) => [m.family, m.version, m.id, m.window])).toEqual([
      ["sonnet", "5.5", "claude-sonnet-5-5", 1_000_000],
      ["opus", "4.1", "claude-opus-4-1-20250805", 200_000],
    ]);
  });
  it("ignores another vendor's ids and bad JSON", () => {
    expect(catalogFromModelList({ data: [{ id: "claude-opus-5" }] }, "gpt")).toEqual([]);
    expect(catalogFromModelList(null, "gpt")).toEqual([]);
    expect(catalogFromLiteLlm({ nope: 1 })).toEqual([]);
  });
});

describe("modelLabel", () => {
  it("names models as the UI and the AI marker do", () => {
    expect(modelLabel({ vendor: "claude", family: "sonnet", version: "5.5" })).toBe("Claude Sonnet 5.5");
    expect(modelLabel({ vendor: "gpt", family: "sol", version: "6.2" })).toBe("GPT-6.2 Sol");
  });
});
