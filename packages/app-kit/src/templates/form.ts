// "form" template — questions people answer and send to the agent: checkboxes,
// one choice, 1–5 scales and text, with a Send button. Each person fills in their
// own; w4.submit saves their answers under `submissions[userId]` and the agent
// answers them under `results[userId]` (shown only in their copy) or in the chat.
import { z } from "zod";
import { FORM_BODY } from "./form-body.js";
import type { TemplateDefinition } from "./types.js";

const Id = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,40}$/, "Ids are letters, digits, - and _ (up to 40)")
  .describe("Stable id, e.g. 'energy'. The answers reach you keyed by it.");

const Choice = z.object({
  id: Id,
  label: z.string().min(1).max(120),
  hint: z.string().max(160).default("").describe("Small grey line under the label."),
});

const Question = z.object({
  id: Id,
  label: z.string().min(1).max(240).describe("The question, e.g. 'Which of these sound like you?'"),
  help: z.string().max(240).default("").describe("One line under the question, e.g. 'Pick all that fit'."),
  kind: z
    .enum(["checkboxes", "choice", "scale", "text"])
    .describe("checkboxes: pick several (a list of ids); choice: pick one (radio buttons, an id); scale: a number from scale.min to scale.max; text: written answer."),
  options: z.array(Choice).max(16).default([]).describe("For checkboxes and choice."),
  min: z.number().int().min(0).max(16).optional().describe("checkboxes: at least this many (default 1 when required)."),
  max: z.number().int().min(1).max(16).optional().describe("checkboxes: at most this many."),
  scale: z
    .object({
      min: z.number().int().min(0).max(1).default(1),
      max: z.number().int().min(3).max(10).default(5),
      low: z.string().max(40).default("").describe("Label of the low end, e.g. 'Not at all'."),
      high: z.string().max(40).default("").describe("Label of the high end, e.g. 'Very much'."),
    })
    .optional()
    .describe("For scale (default 1–5)."),
  placeholder: z.string().max(120).default(""),
  multiline: z.boolean().default(false).describe("text: a bigger box for a longer answer."),
  required: z.boolean().default(true),
  value: z.union([z.string(), z.number(), z.array(z.string())]).optional().describe("Answer picked to begin with (an option id, a number, or ids for checkboxes)."),
});

export const FormData = z
  .object({
    title: z.string().default("Questions").describe("App title, e.g. 'Personality check-in'."),
    eyebrow: z.string().default("").describe("Tiny caps line above the heading."),
    heading: z.string().describe("Big heading, e.g. 'A few questions about you.'"),
    intro: z.string().default("").describe("A sentence or two on what this is for and what happens with the answers."),
    questions: z.array(Question).min(1).max(24),
    submitLabel: z.string().max(30).default("Send"),
    waiting: z.string().max(200).default("Sent. The answer will show here or in the chat.").describe("Shown after sending, until you answer."),
    resultLabel: z.string().max(40).default("Your result").describe("Small caps line above the answer you show in the app."),
    footer: z.string().default("").describe("Small closing line, e.g. 'Not a clinical assessment'."),
  })
  .superRefine((d, ctx) => {
    const ids = new Set<string>();
    d.questions.forEach((q, i) => {
      if (ids.has(q.id)) ctx.addIssue({ code: "custom", path: ["questions", i, "id"], message: `Two questions have the id "${q.id}"` });
      ids.add(q.id);
      if ((q.kind === "checkboxes" || q.kind === "choice") && q.options.length < 2) ctx.addIssue({ code: "custom", path: ["questions", i, "options"], message: `"${q.id}" needs at least two options` });
    });
  });
export type FormData = z.infer<typeof FormData>;

const example: FormData = {
  title: "Team check-in",
  eyebrow: "Two minutes",
  heading: "How's the week going?",
  intro: "Answer for yourself. Yael reads everyone's answers and suggests what to change next week.",
  questions: [
    {
      id: "wins", label: "What went well?", help: "Pick all that fit", kind: "checkboxes", min: 1, max: 3, placeholder: "", multiline: false, required: true,
      options: [{ id: "focus", label: "Focus time", hint: "" }, { id: "help", label: "Getting help quickly", hint: "" }, { id: "shipping", label: "Shipping something", hint: "" }, { id: "meetings", label: "Useful meetings", hint: "" }],
    },
    { id: "energy", label: "How's your energy?", help: "", kind: "scale", options: [], scale: { min: 1, max: 5, low: "Drained", high: "Great" }, placeholder: "", multiline: false, required: true },
    {
      id: "pace", label: "Next week should be…", help: "", kind: "choice", placeholder: "", multiline: false, required: true, value: "same",
      options: [{ id: "slower", label: "Slower", hint: "Fewer meetings, more finishing" }, { id: "same", label: "About the same", hint: "" }, { id: "faster", label: "Faster", hint: "We have room" }],
    },
    { id: "note", label: "Anything else?", help: "", kind: "text", options: [], placeholder: "Optional", multiline: true, required: false },
  ],
  submitLabel: "Send to Yael",
  waiting: "Sent. Yael answers once everyone's in.",
  resultLabel: "Yael's take",
  footer: "Answers are shared with the conversation.",
};

export const formTemplate: TemplateDefinition<FormData> = {
  name: "form",
  description:
    "Questions each person answers and sends to you: checkboxes (pick several), one choice (radio buttons), " +
    "1–5 scales and text, with a Send button. Their answers reach you as a new turn with the values by question id; " +
    "answer in the app (each person's result shows in their copy: a title, paragraphs and scored items) or in the chat. " +
    "Use for questionnaires, quizzes, check-ins, intake and sign-up forms.",
  schema: FormData as unknown as z.ZodType<FormData>,
  icon: "clipboard-list",
  body: FORM_BODY,
  initialState: (d) => ({ ...d, submissions: {}, results: {} }),
  title: (d) => d.title,
  summary: (d) => `${d.questions.length} question${d.questions.length === 1 ? "" : "s"} · answer and send`,
  example,
};
