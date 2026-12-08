// Model ids → { vendor, family, version }: the catalog the model picker shows. The rules are in
// docs/plan/ai/1-connection.md ("Model catalog rules").

import { FAMILIES, type CatalogModel, type Family, type ModelChoice, type Vendor } from "./types";

const PREFIXES = ["bedrock/converse/", "bedrock/", "bedrock_mantle/", "openai/", "anthropic/", "global.", "us.", "eu.", "apac.", "anthropic.", "openai."];
// claude-haiku-4-5-20251001-v1:0 → Haiku 4.5; claude-opus-5 → Opus 5; claude-opus-4-6-v1 → Opus 4.6.
const CLAUDE = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:-v\d+(?::\d+)?)?(?:\[1m\])?$/;
// gpt-6.2-sol → Sol 6.2 (a dated snapshot is allowed: gpt-6-astra-2026-03-01).
const GPT = /^gpt-(\d+(?:\.\d+)?)-(sol|astra|luna|terra)(?:-\d{4}-\d{2}-\d{2})?$/;
/** Modes a chat feature can use. LiteLLM also lists batch, embedding, image and audio aliases. */
const USABLE_MODES = new Set(["chat", "responses"]);

/** The model behind an id, without its routing prefixes: "bedrock/global.anthropic.claude-sonnet-5-5" → "claude-sonnet-5-5". */
export function bareModel(id: string): string {
  let rest = id.trim().toLowerCase();
  for (let changed = true; changed; ) {
    changed = false;
    for (const p of PREFIXES) {
      if (rest.startsWith(p)) {
        rest = rest.slice(p.length);
        changed = true;
      }
    }
  }
  return rest;
}

/** What a model id is, or null for anything outside the GPT and Claude families (Llama, GLM, GPT 5.5…). */
export function parseModel(id: string): { vendor: Vendor; family: Family; version: string } | null {
  const bare = bareModel(id);
  const claude = CLAUDE.exec(bare);
  if (claude) {
    const [, family, major, minor] = claude;
    return { vendor: "claude", family: family as Family, version: minor ? `${major}.${minor}` : major! };
  }
  const gpt = GPT.exec(bare);
  if (gpt) return { vendor: "gpt", family: gpt[2] as Family, version: gpt[1]! };
  return null;
}

/** Newest first: "6.2" > "6.1" > "6" > "5.6". */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** One alias as a connection lists it. */
export interface ListedModel {
  /** The id to call. */
  id: string;
  /** The model behind it (LiteLLM's `litellm_params.model`); the id itself on direct APIs. */
  underlying: string;
  mode: string | null;
  window: number | null;
}

interface Candidate extends CatalogModel {
  chat: boolean;
  batchAlias: boolean;
}

/** Better first: chat mode, then the larger window, then an alias without "batch" in it. */
function better(a: Candidate, b: Candidate): Candidate {
  if (a.chat !== b.chat) return a.chat ? a : b;
  if ((a.window ?? 0) !== (b.window ?? 0)) return (a.window ?? 0) > (b.window ?? 0) ? a : b;
  if (a.batchAlias !== b.batchAlias) return a.batchAlias ? b : a;
  return a.id <= b.id ? a : b;
}

/** Parse, drop what a chat feature can't use, dedupe by (vendor, family, version) and sort for the picker. */
export function buildCatalog(listed: readonly ListedModel[]): CatalogModel[] {
  const best = new Map<string, Candidate>();
  for (const m of listed) {
    if (m.mode !== null && !USABLE_MODES.has(m.mode)) continue;
    const parsed = parseModel(m.underlying);
    if (!parsed) continue;
    const candidate: Candidate = {
      ...parsed,
      id: m.id,
      window: m.window,
      chat: m.mode === "chat" || m.mode === null,
      batchAlias: m.id.includes("batch"),
    };
    const key = `${parsed.vendor}/${parsed.family}/${parsed.version}`;
    const seen = best.get(key);
    best.set(key, seen ? better(seen, candidate) : candidate);
  }
  return [...best.values()].map(({ chat: _c, batchAlias: _b, ...model }) => model).sort(pickerOrder);
}

function familyRank(m: { vendor: Vendor; family: Family }): number {
  return (FAMILIES[m.vendor] as readonly string[]).indexOf(m.family);
}

/** Claude before GPT, families in FAMILIES order, newest version first. */
function pickerOrder(a: CatalogModel, b: CatalogModel): number {
  if (a.vendor !== b.vendor) return a.vendor === "claude" ? -1 : 1;
  if (a.family !== b.family) return familyRank(a) - familyRank(b);
  return compareVersions(a.version, b.version);
}

/** LiteLLM's `GET /v1/model/info` → the catalog. */
export function catalogFromLiteLlm(json: unknown): CatalogModel[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const listed = data.flatMap((row): ListedModel[] => {
    const r = row as { model_name?: unknown; litellm_params?: { model?: unknown }; model_info?: { mode?: unknown; max_input_tokens?: unknown } };
    if (typeof r.model_name !== "string") return [];
    const underlying = typeof r.litellm_params?.model === "string" ? r.litellm_params.model : r.model_name;
    const mode = typeof r.model_info?.mode === "string" ? r.model_info.mode : null;
    const window = typeof r.model_info?.max_input_tokens === "number" ? r.model_info.max_input_tokens : null;
    return [{ id: r.model_name, underlying, mode, window }];
  });
  return buildCatalog(listed);
}

/** Context windows for direct APIs, which don't report them. Conservative: a smaller window only means map-reduce sooner. */
export function knownWindow(vendor: Vendor, version: string): number {
  if (vendor === "gpt") return 272_000;
  const atLeast46 = compareVersions(version, "4.6") <= 0; // newest-first order: ≤ 0 means version ≥ 4.6
  return atLeast46 ? 1_000_000 : 200_000;
}

/** A direct API's `GET /v1/models` (OpenAI and Anthropic both answer `{ data: [{ id }] }`) → the catalog. */
export function catalogFromModelList(json: unknown, vendor: Vendor): CatalogModel[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const listed = data.flatMap((row): ListedModel[] => {
    const id = (row as { id?: unknown })?.id;
    if (typeof id !== "string") return [];
    const parsed = parseModel(id);
    if (!parsed || parsed.vendor !== vendor) return [];
    return [{ id, underlying: id, mode: "chat", window: knownWindow(vendor, parsed.version) }];
  });
  // Direct APIs list dated snapshots next to their alias. They tie on mode and window, and the undated alias is a
  // prefix of the snapshot's id, so `better` keeps it.
  return buildCatalog(listed);
}

/** The picker's tree: vendor → family → versions, newest first. */
export function groupCatalog(catalog: readonly CatalogModel[]): { vendor: Vendor; families: { family: Family; versions: CatalogModel[] }[] }[] {
  const out: { vendor: Vendor; families: { family: Family; versions: CatalogModel[] }[] }[] = [];
  for (const m of [...catalog].sort(pickerOrder)) {
    let v = out.find((g) => g.vendor === m.vendor);
    if (!v) out.push((v = { vendor: m.vendor, families: [] }));
    let f = v.families.find((g) => g.family === m.family);
    if (!f) v.families.push((f = { family: m.family, versions: [] }));
    f.versions.push(m);
  }
  return out;
}

/** The default: Claude Sonnet, newest; otherwise the first family the connection serves. */
export function defaultChoice(catalog: readonly CatalogModel[]): ModelChoice | null {
  const sonnet = catalog.some((m) => m.vendor === "claude" && m.family === "sonnet");
  if (sonnet) return { vendor: "claude", family: "sonnet", version: "latest" };
  const first = [...catalog].sort(pickerOrder)[0];
  return first ? { vendor: first.vendor, family: first.family, version: "latest" } : null;
}

/**
 * The model to call for a choice. "latest" is the family's newest. A pinned version that's gone falls back to the
 * newest in the family (`fallback: true`, so the UI can say so once). Null when the family isn't served.
 */
export function resolveChoice(catalog: readonly CatalogModel[], choice: ModelChoice): { model: CatalogModel; fallback: boolean } | null {
  const family = catalog.filter((m) => m.vendor === choice.vendor && m.family === choice.family).sort(pickerOrder);
  if (family.length === 0) return null;
  if (choice.version !== "latest") {
    const pinned = family.find((m) => m.version === choice.version);
    if (pinned) return { model: pinned, fallback: false };
  }
  return { model: family[0]!, fallback: choice.version !== "latest" };
}

const FAMILY_NAMES: Record<Family, string> = {
  sol: "Sol", astra: "Astra", luna: "Luna", terra: "Terra",
  opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable",
};

export function familyName(family: Family): string {
  return FAMILY_NAMES[family];
}

export function vendorName(vendor: Vendor): string {
  return vendor === "gpt" ? "GPT" : "Claude";
}

/** How a model is named in the UI and on sent results: "Claude Sonnet 5.5", "GPT-6.2 Sol". */
export function modelLabel(m: { vendor: Vendor; family: Family; version: string }): string {
  return m.vendor === "claude" ? `Claude ${FAMILY_NAMES[m.family]} ${m.version}` : `GPT-${m.version} ${FAMILY_NAMES[m.family]}`;
}
