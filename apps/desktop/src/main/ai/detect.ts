// This Mac's model setup: the LiteLLM proxy Claude Code already uses. Apps opened from the Dock don't get the
// shell's environment, so the file is read first (~/.claude/settings.json → env), then process.env (a dev run
// from a terminal). Only the setup's shape leaves this file; the token is read again at every use.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AiConnection } from "@w4/ai";
import type { DeviceSetup } from "../../shared/ai";
import type { DeviceAccess } from "./core";

type Env = Record<string, string | undefined>;

/** Claude Code's settings file; harness runs point W4_AI_SETTINGS at a fixture instead. */
export function settingsFile(env: Env = process.env, allowOverride = false): string {
  return (allowOverride && env.W4_AI_SETTINGS) || join(homedir(), ".claude", "settings.json");
}

/** The settings file's `env`, or null when it's missing or broken. */
export function readSettingsEnv(file: string): Env | null {
  if (!existsSync(file)) return null;
  try {
    const env = (JSON.parse(readFileSync(file, "utf8")) as { env?: unknown }).env;
    if (!env || typeof env !== "object") return null;
    return Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v === "string")) as Env;
  } catch {
    return null;
  }
}

interface Found {
  setup: DeviceSetup;
  baseUrl: string | null;
  token: string | null;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** One source's variables → what they describe, or null when they don't describe a setup. */
export function setupFrom(env: Env, from: DeviceSetup["from"]): Found | null {
  const bedrockBase = env.ANTHROPIC_BEDROCK_BASE_URL?.trim() || null;
  // LiteLLM's root: ANTHROPIC_BASE_URL, or the Bedrock pass-through's URL without its /bedrock.
  const base = (env.ANTHROPIC_BASE_URL?.trim() || bedrockBase?.replace(/\/bedrock\/?$/, "") || "").replace(/\/+$/, "") || null;
  const token = env.ANTHROPIC_AUTH_TOKEN?.trim() || null;
  const usesBedrock = env.CLAUDE_CODE_USE_BEDROCK === "1";
  const bedrock = usesBedrock && Boolean(bedrockBase);
  const host = base ? hostOf(base) : null;
  if (base && host && token) return { setup: { kind: "litellm", host, from, bedrock }, baseUrl: base, token };
  // Bedrock with the AWS credentials on this Mac, no proxy: not supported yet (phase 9).
  if (usesBedrock && env.CLAUDE_CODE_SKIP_BEDROCK_AUTH !== "1") {
    const region = env.AWS_REGION ?? "us-east-1";
    return { setup: { kind: "bedrock-aws", host: `bedrock-runtime.${region}.amazonaws.com`, from, bedrock: true }, baseUrl: null, token: null };
  }
  return null;
}

/** Claude Code's settings first, then the environment. */
export function findSetup(file: string, env: Env): Found | null {
  const fromFile = readSettingsEnv(file);
  return (fromFile && setupFrom(fromFile, "claude-code")) ?? setupFrom(env, "environment");
}

/** The DeviceAccess the core uses: detect() and connection() both read the files again. */
export function deviceAccess(file: string, env: Env = process.env): DeviceAccess {
  return {
    detect: () => findSetup(file, env)?.setup ?? null,
    connection(): AiConnection | null {
      const found = findSetup(file, env);
      if (!found || found.setup.kind !== "litellm" || !found.baseUrl || !found.token) return null;
      return { kind: "litellm", baseUrl: found.baseUrl, key: found.token };
    },
  };
}
