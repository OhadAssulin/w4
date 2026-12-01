// Shared-state merge semantics for Web4 apps (agent side).
//
// Patches follow JSON Merge Patch (RFC 7386): objects merge recursively,
// `null` deletes a key, arrays and scalars replace. On top of that, an
// object key spelled exactly "$me" is replaced by the caller's user id, so
// an app can write `{ votes: { $me: "oak" } }` and two people voting at the
// same time never overwrite each other. The in-iframe runtime implements
// the same rules for optimistic updates.

export type JsonObject = Record<string, unknown>;

/** Keys that could pollute prototypes if merged blindly. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 32;

export const ME_KEY = "$me";

export function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneJson<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * Apply a merge patch to `target` and return a new value (inputs are not mutated).
 * @param me user id substituted for "$me" keys (left as-is when undefined).
 */
export function mergePatch(target: unknown, patch: unknown, me?: string, depth = 0): unknown {
  if (depth > MAX_DEPTH) throw new Error("State patch is nested too deeply");
  if (!isPlainObject(patch)) return cloneJson(patch);
  const out: JsonObject = isPlainObject(target) ? { ...target } : {};
  for (const [rawKey, value] of Object.entries(patch)) {
    const key = rawKey === ME_KEY && me ? me : rawKey;
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (value === null) delete out[key];
    else out[key] = mergePatch(out[key], value, me, depth + 1);
  }
  return out;
}

/** Merge a patch into a state object (always returns an object). */
export function mergeState(state: JsonObject, patch: JsonObject, me?: string): JsonObject {
  const next = mergePatch(state, patch, me);
  return isPlainObject(next) ? next : {};
}
