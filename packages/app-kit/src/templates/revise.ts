// Changing a template app in place: its data comes back from the shared state
// (what the agent edits), and the re-rendered state keeps what people did with
// it (likes, votes, their toggles) unless the agent changed that part on purpose.
import { IMAGE_REF, IMAGES_ELEMENT_ID, TEMPLATES } from "./index.js";
import type { TemplateName } from "./types.js";

type State = Record<string, unknown>;

interface Revisable {
  /** Keys initialState adds (or reshapes) on top of the data. */
  derived: string[];
  /** Data back from the state (the reshaped keys in their data form). */
  data(state: State): State;
  /** Per-person maps: always kept from the current state. */
  people: string[];
  /** Shared settings people change: kept unless the agent's new data changes their defaults. */
  settings: string[];
}

const obj = (v: unknown): State => (v && typeof v === "object" && !Array.isArray(v) ? (v as State) : {});
const omit = (state: State, keys: string[]) => Object.fromEntries(Object.entries(state).filter(([k]) => !keys.includes(k)));

const REVISABLE: Record<TemplateName, Revisable> = {
  shortlist: {
    derived: ["budgetValue", "filtersOn", "compare", "likes"],
    data: (s) => ({
      ...omit(s, ["budgetValue", "filtersOn", "compare", "likes"]),
      compare: Object.entries(obj(s.compare))
        .filter(([, on]) => on)
        .map(([id]) => id),
    }),
    people: ["likes"],
    settings: ["budgetValue", "filtersOn", "compare"],
  },
  poll: {
    derived: ["fieldValues", "votes"],
    // Votes are people's (kept below); the data starts with none.
    data: (s) => ({ ...omit(s, ["fieldValues", "votes"]), votes: {} }),
    people: ["votes"],
    settings: ["fieldValues"],
  },
  briefing: {
    derived: ["prefsOn"],
    data: (s) => omit(s, ["prefsOn"]),
    people: [],
    settings: ["prefsOn"],
  },
  form: {
    derived: ["submissions", "results"],
    // What people sent, and what they got back, stays theirs when the questions change.
    data: (s) => omit(s, ["submissions", "results"]),
    people: ["submissions", "results"],
    settings: [],
  },
};

/** Pure: the template data behind an app's state (photo references stay "w4img:<n>"). */
export function templateDataFromState(name: TemplateName, state: State): State {
  return REVISABLE[name].data(state);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** One setting: people's value where the agent left the default alone, the new default where it changed it. */
function keepSetting(fresh: unknown, oldDefault: unknown, current: unknown): unknown {
  if (current === undefined) return fresh;
  const f = obj(fresh);
  if (fresh && typeof fresh === "object" && !Array.isArray(fresh) && current && typeof current === "object" && !Array.isArray(current)) {
    const o = obj(oldDefault);
    const c = obj(current);
    return Object.fromEntries(Object.keys(f).map((k) => [k, same(f[k], o[k]) && k in c ? c[k] : f[k]]));
  }
  return same(fresh, oldDefault) ? current : fresh;
}

/**
 * Pure: the state after re-rendering a template app. `fresh` is the new data's
 * initial state, `oldDefaults` the old data's, `current` the shared state now.
 */
export function keepPeoplesState(name: TemplateName, fresh: State, oldDefaults: State, current: State): State {
  const r = REVISABLE[name];
  const next: State = { ...fresh };
  for (const k of r.people) if (k in current) next[k] = current[k];
  for (const k of r.settings) next[k] = keepSetting(fresh[k], oldDefaults[k], current[k]);
  return next;
}

/** The initial state a template gives this data (for keepPeoplesState's `oldDefaults`). Throws if the data doesn't fit. */
export function templateDefaults(name: TemplateName, data: unknown): State {
  const t = TEMPLATES[name] as unknown as { schema: { parse(d: unknown): unknown }; initialState(d: unknown): State };
  return t.initialState(t.schema.parse(data));
}

/** The photos a rendered app carries in its document (by "w4img:<n>"). */
export function imagesOfDocument(html: string): string[] {
  const m = new RegExp(`<script type="application/json" id="${IMAGES_ELEMENT_ID}">([\\s\\S]*?)</script>`).exec(html);
  if (!m) return [];
  try {
    const list = JSON.parse(m[1]!) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Pure: "w4img:<n>" references back to the photos they stand for, so a re-render lifts them again. */
export function restoreImages<T>(value: T, images: string[]): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string" && v.startsWith(IMAGE_REF)) return images[Number(v.slice(IMAGE_REF.length))] ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}
