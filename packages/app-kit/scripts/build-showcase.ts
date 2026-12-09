// Renders every showcase template from its example data into showcase/<name>.html,
// with the fonts a W4 host provides (DM Sans + Newsreader as data: URLs) and a
// few fake participants. Screenshot them with scripts/screenshot.mjs (Electron).
//   npx tsx packages/app-kit/scripts/build-showcase.ts
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TEMPLATES, TEMPLATE_NAMES, buildAppDocument, byteLength, renderTemplate, type TemplateName } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const outDir = join(here, "../showcase");
const fontFile = (pkg: string, file: string) =>
  join(root, `node_modules/.pnpm/@fontsource-variable+${pkg}@5.3.0/node_modules/@fontsource-variable/${pkg}/files/${file}`);
const dataUrl = (path: string) => `data:font/woff2;base64,${readFileSync(path).toString("base64")}`;

const FONTS = `<style id="host-fonts">
@font-face{font-family:"DM Sans Variable";font-style:normal;font-display:block;font-weight:100 1000;src:url(${dataUrl(fontFile("dm-sans", "dm-sans-latin-wght-normal.woff2"))}) format("woff2-variations");}
@font-face{font-family:"Newsreader Variable";font-style:normal;font-display:block;font-weight:200 800;src:url(${dataUrl(fontFile("newsreader", "newsreader-latin-opsz-normal.woff2"))}) format("woff2-variations");}
</style>`;

const ME = { userId: "@alex:w4.local", displayName: "Alex" };
const participants = [
  { ...ME, isAgent: false },
  { userId: "@maya:w4.local", displayName: "Maya", isAgent: false },
  { userId: "@noa:w4.local", displayName: "Noa", isAgent: false },
  { userId: "@leo:w4.local", displayName: "Leo", isAgent: false },
  { userId: "@dani:w4.local", displayName: "Dani", isAgent: false },
  { userId: "@agent-noa:w4.local", displayName: "Noa", isAgent: true },
];

/** Some activity so the screenshots show multiplayer state. */
const activity: Record<TemplateName, Record<string, unknown>> = {
  shortlist: { likes: { [ME.userId]: { "alder-s": true }, "@maya:w4.local": { "alder-s": true, "meridian-t": true } } },
  poll: { votes: { "@noa:w4.local": "oat-oak", "@maya:w4.local": "oat-oak", "@leo:w4.local": "early-bird", [ME.userId]: "oat-oak" } },
  briefing: {},
  form: {
    submissions: { "@maya:w4.local": { values: {}, at: 0 }, "@noa:w4.local": { values: {}, at: 0 } },
  },
};

mkdirSync(outDir, { recursive: true });
for (const name of TEMPLATE_NAMES) {
  const app = renderTemplate(name, TEMPLATES[name].example);
  const state = { ...app.state, ...activity[name] };
  const doc = buildAppDocument({ title: app.title, html: app.html, state, participants });
  const withHost = doc
    .replace("<script>window.__W4_BOOT__=", `${FONTS}\n<script>window.__W4_BOOT__=`)
    .replace('"participants":', `"me":${JSON.stringify(ME)},"participants":`);
  writeFileSync(join(outDir, `${name}.html`), withHost);
  console.log(`${name}: ${(byteLength(doc) / 1024).toFixed(1)} KB document (without host fonts)`);
}
