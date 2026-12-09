// Showcase templates: hand-built apps an agent instantiates with data.
import type { z } from "zod";

export const TEMPLATE_NAMES = ["shortlist", "poll", "briefing", "form"] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];

export interface TemplateDefinition<T = unknown> {
  name: TemplateName;
  /** One paragraph for the LLM: when to pick this template and what it shows. */
  description: string;
  /** Zod schema of the data object the agent fills in. */
  schema: z.ZodType<T>;
  /** Default Lucide icon for the app card. */
  icon: string;
  /** Static body HTML + <script> that renders from `w4.state` (data-independent). */
  body: string;
  /** Initial shared state for validated data. */
  initialState(data: T): Record<string, unknown>;
  title(data: T): string;
  summary(data: T): string;
  /** Realistic sample data (showcase, tests, docs). */
  example: T;
}

/** What renderTemplate returns; feed `html` + `state` to buildAppDocument. */
export interface RenderedTemplate {
  template: TemplateName;
  title: string;
  summary: string;
  icon: string;
  html: string;
  state: Record<string, unknown>;
}
