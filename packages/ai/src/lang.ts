// The script a text is written in, told locally with no model call. It only orders menus (Translate first
// for a script you don't read) and picks the translation's target.

export type Script =
  | "latin" | "hebrew" | "arabic" | "cyrillic" | "greek" | "han" | "kana" | "hangul"
  | "thai" | "devanagari" | "bengali" | "tamil" | "armenian" | "georgian" | "ethiopic";

const SCRIPTS: [Script, RegExp][] = [
  ["latin", /\p{Script=Latin}/u],
  ["hebrew", /\p{Script=Hebrew}/u],
  ["arabic", /\p{Script=Arabic}/u],
  ["cyrillic", /\p{Script=Cyrillic}/u],
  ["greek", /\p{Script=Greek}/u],
  ["han", /\p{Script=Han}/u],
  ["kana", /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ["hangul", /\p{Script=Hangul}/u],
  ["thai", /\p{Script=Thai}/u],
  ["devanagari", /\p{Script=Devanagari}/u],
  ["bengali", /\p{Script=Bengali}/u],
  ["tamil", /\p{Script=Tamil}/u],
  ["armenian", /\p{Script=Armenian}/u],
  ["georgian", /\p{Script=Georgian}/u],
  ["ethiopic", /\p{Script=Ethiopic}/u],
];

/** Links, mentions, code and emoji say nothing about the language. */
function prose(text: string): string {
  return text
    .replace(/```[\s\S]*?```|`[^`]*`/g, " ")
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .replace(/[@#][\p{L}\p{N}_.-]+/gu, " ");
}

/** The script most letters are in, or null for text with no letters (emoji, numbers, a link). */
export function detectScript(text: string): Script | null {
  const counts = new Map<Script, number>();
  for (const ch of prose(text)) {
    if (!/\p{L}/u.test(ch)) continue;
    const script = SCRIPTS.find(([, re]) => re.test(ch))?.[0];
    if (script) counts.set(script, (counts.get(script) ?? 0) + 1);
  }
  // Japanese mixes kana and kanji: any kana makes it kana.
  if ((counts.get("kana") ?? 0) > 0 && (counts.get("han") ?? 0) > 0) {
    counts.set("kana", counts.get("kana")! + counts.get("han")!);
    counts.delete("han");
  }
  let best: Script | null = null;
  let most = 0;
  for (const [script, n] of counts) if (n > most) [best, most] = [script, n];
  return best;
}

const LANGUAGE_SCRIPTS: Record<string, Script> = {
  he: "hebrew", yi: "hebrew", ar: "arabic", fa: "arabic", ur: "arabic", ru: "cyrillic", uk: "cyrillic",
  bg: "cyrillic", sr: "cyrillic", be: "cyrillic", kk: "cyrillic", mk: "cyrillic", el: "greek", zh: "han",
  ja: "kana", ko: "hangul", th: "thai", hi: "devanagari", mr: "devanagari", ne: "devanagari", bn: "bengali",
  ta: "tamil", hy: "armenian", ka: "georgian", am: "ethiopic",
};

/** The script a language is written in ("he" → hebrew; anything unlisted is Latin). */
export function scriptOf(language: string): Script {
  return LANGUAGE_SCRIPTS[language.toLowerCase().split(/[-_]/)[0]!] ?? "latin";
}

/** A language tag's English name for prompts ("he" → "Hebrew"). */
export function languageName(language: string, displayIn = "en"): string {
  try {
    return new Intl.DisplayNames([displayIn], { type: "language" }).of(language) ?? language;
  } catch {
    return language;
  }
}

export interface TranslatePlan {
  /** Put Translate first in the message's menu: its script isn't one you read. */
  first: boolean;
  /** The language to translate into. */
  target: string;
  /** If the text turns out to be in `target` already, translate into this instead (null: there's none). */
  alternate: string | null;
}

/**
 * Where a message's translation goes. Your language, unless the text is visibly in it already (a non-Latin script
 * that's yours), then your first "Also read" language, or English. Latin script can't be told apart (English,
 * Spanish…), so the model gets the alternate to use if the text is already in the target.
 */
export function planTranslation(text: string, language: string, alsoRead: readonly string[]): TranslatePlan {
  const script = detectScript(text);
  const yours = new Set([language, ...alsoRead].map(scriptOf));
  const first = script !== null && !yours.has(script);
  const fallback = alsoRead[0] ?? (/^en\b/i.test(language) ? null : "en");
  if (script !== null && script !== "latin" && script === scriptOf(language)) {
    return { first, target: fallback ?? "en", alternate: null };
  }
  return { first, target: language, alternate: fallback };
}
