// Small pieces shared by the showcase templates: zod building blocks and
// in-iframe JS helpers (icons, art tiles, avatars). The JS is plain ES2020
// kept in strings; never use backticks or "${" inside it.
import { z } from "zod";

export const ArtSchema = z
  .object({
    label: z.string().optional().describe("Text on the tile. Defaults to the option name."),
    caps: z.boolean().default(false).describe("Render the label as small spaced capitals instead of serif."),
    tone: z
      .enum(["sage", "peach", "lav", "sky", "rose", "sand"])
      .optional()
      .describe("Pastel tone of the generated tile. Defaults to a rotating palette."),
    motif: z.enum(["none", "guitar"]).default("none").describe("Optional line illustration on the tile."),
  })
  .describe("Generated illustration used when no image is given (no network images allowed).");

export const ImageSchema = z
  .string()
  .regex(/^data:image\/(png|jpe?g|webp|gif|svg\+xml);/, "Images must be data: URIs (apps have no network access)")
  .describe("Optional data: URI image. Never a http(s) URL.");

export const CreditSchema = z
  .string()
  .max(160)
  .describe("Who took the photo and its license, shown on it, e.g. 'Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons'.");

export const ChipSchema = z.object({
  id: z.string().describe("Stable id, e.g. 'blues'."),
  label: z.string().describe("Chip text, e.g. 'Blues'."),
  on: z.boolean().default(false).describe("Selected initially."),
});

export const SpecSchema = z.object({ label: z.string(), value: z.string() });

export const ICON_PATHS: Record<string, string> = {
  pin: "<path d='M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z'/><circle cx='12' cy='9.5' r='2.5'/>",
  clock: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/>",
  calendar:
    "<rect x='3.5' y='5' width='17' height='15' rx='2'/><path d='M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01'/>",
  heart: "<path d='M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'/>",
  arrow: "<path d='M5 12h14M13 6l6 6-6 6'/>",
  out: "<path d='M7 17L17 7M8 7h9v9'/>",
  car: "<path d='M5 16v-5l2-5h10l2 5v5zM5 16v2M19 16v2M8 13h.01M16 13h.01'/>",
  walk: "<circle cx='13' cy='4.5' r='1.5'/><path d='M10 21l2-6 3 3v3M8 12l3-4 3 1 2 3M12 15l-1-4'/>",
  bike: "<circle cx='6' cy='16' r='3.5'/><circle cx='18' cy='16' r='3.5'/><path d='M6 16l4-7h5l3 7M10 9l2 7'/>",
  parking: "<rect x='4' y='4' width='16' height='16' rx='3'/><path d='M10 16V8h3a2.5 2.5 0 0 1 0 5h-3'/>",
  leaf: "<path d='M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7'/>",
  star: "<path d='M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5L12 16.3 7 19l1.1-5.5L4 9.7 9.6 9z'/>",
  access: "<circle cx='12' cy='4.5' r='1.5'/><path d='M6 8h12M12 8v6M9 21l3-7 3 7'/>",
  chat: "<path d='M5 18l-1 3 4-1.5A8.5 8.5 0 1 0 5 18z'/>",
  spark: "<path d='M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'/>",
  info: "<circle cx='12' cy='12' r='9'/><path d='M12 11v5M12 8h.01'/>",
};

export const IconName = z.enum(Object.keys(ICON_PATHS) as [string, ...string[]]);

const GUITAR =
  "<svg viewBox='0 0 100 200' aria-hidden='true' stroke='currentColor' stroke-width='1.6' stroke-linejoin='round'>" +
  "<path fill='var(--art-band)' d='M45 4h10l2 22H43zM46.5 26h7v86h-7z'/>" +
  "<path fill='var(--art-shape)' d='M50 112c-6-10-14-16-22-14-8 2-9 10-6 18 3 8 2 14-4 22-7 10-8 26 2 38 10 12 24 16 30 16s20-4 30-16c10-12 9-28 2-38-6-8-7-14-4-22 3-8 2-16-6-18-8-2-16 4-22 14z'/>" +
  "<path fill='#fff' d='M43 128h14v5H43zM43 142h14v5H43zM43 156h14v5H43z'/><path d='M41 176h18'/></svg>";

/**
 * Minify our own hand-written template scripts: drop indentation, blank lines and
 * whitespace next to punctuation outside string literals. Not a general JS
 * minifier: the scripts must avoid regex literals containing quotes or spaces,
 * comments, template literals and `a - -b` style expressions (tests parse the output).
 */
export function compactJs(src: string): string {
  const lines = src.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  let out = "";
  let code = "";
  const flush = () => {
    out += code.replace(/[ \t]*([{}();,=+\-*:?<>&|![\]])[ \t]*/g, "$1");
    code = "";
  };
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i]!;
    if (c !== '"' && c !== "'") {
      code += c;
      continue;
    }
    flush();
    let j = i + 1;
    while (j < lines.length && lines[j] !== c) j += lines[j] === "\\" ? 2 : 1;
    out += lines.slice(i, j + 1);
    i = j;
  }
  flush();
  return out;
}

/** Collapse whitespace between tags in template markup. */
export function compactHtml(src: string): string {
  return src.replace(/>\s+</g, "><").trim();
}

/** Build the in-iframe helpers. Only the icons and parts a template needs are embedded. */
export function sharedJs(icons: string[], parts: Array<"art" | "people"> = ["art", "people"]): string {
  const table = Object.fromEntries(icons.map((n) => [n, ICON_PATHS[n] ?? ""]));
  const core = String.raw`
var h = w4.h, ICONS = ${JSON.stringify(table)};
function $(id) { return document.getElementById(id); }
function icon(name) {
  var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONS[name] || ""; return s;
}
function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
function put(id, kids) { var el = $(id); el.replaceChildren.apply(el, kids); }
function flag(id, on) { var p = {}; p[id] = on ? null : true; return p; }
function empty(title, text) { return h("div", { class: "empty" }, h("div", { class: "empty-title" }, title), text); }
`;
  const art = String.raw`
var TONES = ["sage", "peach", "lav", "sky", "rose", "sand"], GUITAR = ${JSON.stringify(GUITAR)};
var PHOTOS = null;
/** A photo: inline, or "w4img:<n>" from the document's photos (they don't travel in the shared state). */
function photo(src) {
  if (typeof src !== "string" || src.indexOf("w4img:") !== 0) return src;
  if (!PHOTOS) { var el = document.getElementById("w4-images"); PHOTOS = el ? JSON.parse(el.textContent) : []; }
  return PHOTOS[+src.slice(6)] || "";
}
function art(o, i) {
  if (o.image) return h("div", { class: "photo" }, h("img", { src: photo(o.image), alt: o.name || "" }), o.credit ? h("span", { class: "photo-credit" }, o.credit) : null);
  var a = o.art || {}, tone = a.tone || TONES[i % TONES.length];
  var el = h("div", { class: "art tone-" + tone, "aria-hidden": "true" });
  if (a.motif === "guitar") { el.className += " has-motif"; el.innerHTML = GUITAR; }
  else el.appendChild(h("span", { class: "art-label" + (a.caps ? " is-caps" : "") }, a.label || o.name));
  return el;
}
`;
  const people = String.raw`
var AV = ["#e7e0f1", "#f3e6d7", "#dfe8ec", "#e9e4d3", "#f1e1e1", "#efe9df"];
function nm(id) { return id === "$me" ? "You" : w4.nameOf(id); }
function avatar(id, cls) {
  var p = id === "$me" ? { displayName: "You" } : w4.person(id), n = 0;
  for (var k = 0; k < id.length; k++) n = (n * 31 + id.charCodeAt(k)) % 997;
  return h("span", { class: "avatar " + (cls || "avatar-sm"), title: nm(id), style: "--av:" + AV[n % AV.length] },
    w4.initials(p.displayName));
}
function avatars(ids) { return h("span", { class: "avatars" }, ids.slice(0, 5).map(function (id) { return avatar(id); })); }
function names(ids) { return ids.map(nm).join(", "); }
`;
  return compactJs(core + (parts.includes("art") ? art : "") + (parts.includes("people") ? people : ""));
}
