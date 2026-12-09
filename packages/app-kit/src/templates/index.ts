// Template registry: hand-built showcase apps an agent instantiates with data
// (instant, no LLM-generated HTML). Feed the result to buildAppDocument.
import { z } from "zod";
import { scriptSafeJson } from "../document.js";
import { TEMPLATE_NAMES, type RenderedTemplate, type TemplateDefinition, type TemplateName } from "./types.js";
import { shortlistTemplate } from "./shortlist.js";
import { pollTemplate } from "./poll.js";
import { briefingTemplate } from "./briefing.js";
import { formTemplate } from "./form.js";

export * from "./types.js";
export { ShortlistData } from "./shortlist.js";
export { PollData } from "./poll.js";
export { BriefingData } from "./briefing.js";
export { FormData } from "./form.js";

export const TEMPLATES: { [K in TemplateName]: TemplateDefinition<never> } = {
  shortlist: shortlistTemplate,
  poll: pollTemplate,
  briefing: briefingTemplate,
  form: formTemplate,
} as unknown as { [K in TemplateName]: TemplateDefinition<never> };

function def(name: TemplateName): TemplateDefinition<unknown> {
  return TEMPLATES[name] as unknown as TemplateDefinition<unknown>;
}

export function isTemplateName(name: string): name is TemplateName {
  return (TEMPLATE_NAMES as readonly string[]).includes(name);
}

/** JSON Schema of a template's data object (for LLM tool descriptions). */
export function templateJsonSchema(name: TemplateName): Record<string, unknown> {
  return z.toJSONSchema(def(name).schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
}

/** Where photos go in a rendered app: "w4img:<n>" in the state, the photo itself in the document. */
export const IMAGE_REF = "w4img:";
export const IMAGES_ELEMENT_ID = "w4-images";

/**
 * Photos (data: URIs) leave the shared state for the document: the state travels in
 * the app's Matrix event (64 KB at most) and in every update, the document is
 * uploaded once as media. Each photo is replaced by "w4img:<n>"; the templates
 * read them back from the document's JSON block.
 */
export function liftImages(state: Record<string, unknown>): { state: Record<string, unknown>; images: string[] } {
  const images: string[] = [];
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return /^data:image\//.test(v) ? `${IMAGE_REF}${images.push(v) - 1}` : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { state: walk(state) as Record<string, unknown>, images };
}

/** Validate `data` against the template schema and produce body HTML + initial state. Throws ZodError. */
export function renderTemplate(name: TemplateName, data: unknown): RenderedTemplate {
  const t = def(name);
  const parsed = t.schema.parse(data);
  const { state, images } = liftImages(t.initialState(parsed));
  // The photos first, so the body's script finds them on its first render.
  const photos = images.length ? `<script type="application/json" id="${IMAGES_ELEMENT_ID}">${scriptSafeJson(images)}</script>\n` : "";
  return {
    template: name,
    title: t.title(parsed),
    summary: t.summary(parsed),
    icon: t.icon,
    html: photos + t.body,
    state,
  };
}
