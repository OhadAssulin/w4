// Template registry: hand-built showcase apps an agent instantiates with data
// (instant, no LLM-generated HTML). Feed the result to buildAppDocument.
import { z } from "zod";
import { TEMPLATE_NAMES, type RenderedTemplate, type TemplateDefinition, type TemplateName } from "./types.js";
import { shortlistTemplate } from "./shortlist.js";
import { pollTemplate } from "./poll.js";
import { briefingTemplate } from "./briefing.js";

export * from "./types.js";
export { ShortlistData } from "./shortlist.js";
export { PollData } from "./poll.js";
export { BriefingData } from "./briefing.js";

export const TEMPLATES: { [K in TemplateName]: TemplateDefinition<never> } = {
  shortlist: shortlistTemplate,
  poll: pollTemplate,
  briefing: briefingTemplate,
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

/** Validate `data` against the template schema and produce body HTML + initial state. Throws ZodError. */
export function renderTemplate(name: TemplateName, data: unknown): RenderedTemplate {
  const t = def(name);
  const parsed = t.schema.parse(data);
  return {
    template: name,
    title: t.title(parsed),
    summary: t.summary(parsed),
    icon: t.icon,
    html: t.body,
    state: t.initialState(parsed),
  };
}
