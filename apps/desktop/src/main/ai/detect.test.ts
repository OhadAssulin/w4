import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { deviceAccess, findSetup, readSettingsEnv } from "./detect";

const dir = mkdtempSync(join(tmpdir(), "w4-ai-detect-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function settings(name: string, content: unknown): string {
  const file = join(dir, name);
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}

const LITELLM = {
  env: {
    ANTHROPIC_BASE_URL: "https://litellm.example.com/",
    ANTHROPIC_BEDROCK_BASE_URL: "https://litellm.example.com/bedrock",
    CLAUDE_CODE_USE_BEDROCK: "1",
    CLAUDE_CODE_SKIP_BEDROCK_AUTH: "1",
    ANTHROPIC_AUTH_TOKEN: "sk-file-token",
  },
};

describe("this Mac's setup", () => {
  it("finds Claude Code's LiteLLM proxy, without exposing the token in the setup", () => {
    const found = findSetup(settings("litellm.json", LITELLM), {});
    expect(found?.setup).toEqual({ kind: "litellm", host: "litellm.example.com", from: "claude-code", bedrock: true });
    expect(JSON.stringify(found?.setup)).not.toContain("sk-");
    expect(found?.baseUrl).toBe("https://litellm.example.com");
  });

  it("reads the token again at every use", () => {
    const file = settings("rotate.json", LITELLM);
    const access = deviceAccess(file, {});
    expect(access.connection()?.key).toBe("sk-file-token");
    writeFileSync(file, JSON.stringify({ env: { ...LITELLM.env, ANTHROPIC_AUTH_TOKEN: "sk-rotated" } }));
    expect(access.connection()).toEqual({ kind: "litellm", baseUrl: "https://litellm.example.com", key: "sk-rotated" });
  });

  it("takes LiteLLM's root from the Bedrock pass-through when that's all there is", () => {
    const env = { ANTHROPIC_BEDROCK_BASE_URL: "https://proxy.example.com/bedrock", ANTHROPIC_AUTH_TOKEN: "t", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_SKIP_BEDROCK_AUTH: "1" };
    expect(findSetup(settings("bedrock-base.json", { env }), {})?.baseUrl).toBe("https://proxy.example.com");
  });

  it("isn't found without a token, and falls back to the environment", () => {
    const file = settings("no-token.json", { env: { ANTHROPIC_BASE_URL: "https://litellm.example.com" } });
    expect(findSetup(file, {})).toBeNull();
    const fromEnv = findSetup(file, { ANTHROPIC_BASE_URL: "http://127.0.0.1:4000", ANTHROPIC_AUTH_TOKEN: "t" });
    expect(fromEnv?.setup).toMatchObject({ kind: "litellm", host: "127.0.0.1:4000", from: "environment" });
  });

  it("reports Bedrock through an AWS profile as its own kind (not supported yet)", () => {
    const file = settings("aws.json", { env: { CLAUDE_CODE_USE_BEDROCK: "1", AWS_REGION: "eu-west-1" } });
    expect(findSetup(file, {})?.setup).toEqual({ kind: "bedrock-aws", host: "bedrock-runtime.eu-west-1.amazonaws.com", from: "claude-code", bedrock: true });
    expect(deviceAccess(file, {}).connection()).toBeNull();
  });

  it("survives a broken or missing file", () => {
    expect(readSettingsEnv(settings("broken.json", "{ nope"))).toBeNull();
    expect(readSettingsEnv(join(dir, "missing.json"))).toBeNull();
    expect(findSetup(join(dir, "missing.json"), {})).toBeNull();
  });
});
