// Developer tab: form state → AgentManifest (validated with the shared schema).
import { abilityDrafts, buildAbilities, type AbilityDraft } from "./developer-abilities";
import { AGENT_ID_RE, AgentManifest, configFieldsProblem, type AgentPicture, type AgentRecord, type AgentScope, type ConfigField, type ConfigFieldType, type PricingType, type Screenshot } from "@w4/events";

export const CATEGORIES = ["personal", "work", "community", "shopping", "research", "planning", "developer"] as const;
export const ALL_SCOPES: AgentScope[] = ["read_conversation", "post_messages", "post_apps", "request_approvals", "spend"];

export interface DeveloperForm {
  name: string;
  id: string;
  idTouched: boolean;
  tagline: string;
  description: string;
  avatar: string;
  color: string;
  category: (typeof CATEGORIES)[number];
  runtime: "webhook" | "sdk";
  webhookUrl: string;
  scopes: AgentScope[];
  pricingType: PricingType;
  /** Major units as typed ("8" or "4.50"). */
  price: string;
  currency: string;
  period: "month" | "year";
  trialDays: string;
  unit: string;
  /** Free / sample listings: a label of your own ("Free sample: 3 reports"). */
  freeLabel: string;
  visibility: "public" | "private";
  starterPrompts: string;
  /** Settings people fill in when they add it. */
  config: FieldDraft[];
  /** What it offers in the @ menu ("@Atlas:plan"). */
  abilities: AbilityDraft[];
  /** Uploaded (mxc://) pictures of conversations and apps it makes. */
  screenshots: Screenshot[];
  /** Profile pictures it offers (the first is its default face). */
  pictures: AgentPicture[];
  /** Editing an agent you already registered (its id). */
  editing: string | null;
}

/** One settings field as the developer edits it. */
export interface FieldDraft {
  uid: string;
  label: string;
  key: string;
  keyTouched: boolean;
  type: ConfigFieldType;
  required: boolean;
  help: string;
  placeholder: string;
  /** Choices for "select", one per line or comma-separated. */
  options: string;
}

let uid = 0;
export const newField = (): FieldDraft => ({ uid: `f${++uid}`, label: "", key: "", keyTouched: false, type: "text", required: false, help: "", placeholder: "", options: "" });

export const keyFor = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "f_$1")
    .slice(0, 40);

export const EMPTY_FORM: DeveloperForm = {
  name: "",
  id: "",
  idTouched: false,
  tagline: "",
  description: "",
  avatar: "🤖",
  color: "#ece7f3",
  category: "personal",
  runtime: "sdk",
  webhookUrl: "",
  scopes: ["read_conversation", "post_messages", "post_apps"],
  pricingType: "free",
  price: "",
  currency: "USD",
  period: "month",
  trialDays: "0",
  unit: "",
  freeLabel: "",
  visibility: "private",
  starterPrompts: "",
  config: [],
  abilities: [],
  screenshots: [],
  pictures: [],
  editing: null,
};

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 39);
}

export function parsePrompts(text: string): string[] {
  return text
    .split(/\n|,/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 6);
}

const splitOptions = (text: string) =>
  text
    .split(/\n|,/)
    .map((o) => o.trim())
    .filter(Boolean);

/** Drafts → ConfigField[], or the first problem. */
export function buildFields(drafts: FieldDraft[]): { ok: true; fields: ConfigField[] } | { ok: false; message: string } {
  const fields: ConfigField[] = [];
  for (const d of drafts) {
    if (!d.label.trim()) return { ok: false, message: "Every setting needs a label." };
    const key = d.key || keyFor(d.label);
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) return { ok: false, message: `"${d.label}": the key must start with a letter and use a–z, 0–9 and _.` };
    fields.push({
      key,
      label: d.label.trim(),
      type: d.type,
      required: d.required,
      help: d.help.trim(),
      placeholder: d.placeholder.trim(),
      options: d.type === "select" ? splitOptions(d.options) : [],
    });
  }
  const problem = configFieldsProblem(fields);
  return problem ? { ok: false, message: problem } : { ok: true, fields };
}

/** "8" / "4.50" → cents. */
export function toCents(text: string): number | null {
  const t = text.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

function buildPricing(form: DeveloperForm): { ok: true; pricing: AgentManifest["pricing"] } | { ok: false; message: string } {
  const type = form.pricingType;
  if (type === "free" || type === "sample") {
    const label = form.freeLabel.trim() || (type === "sample" ? "Free sample" : "Free");
    return { ok: true, pricing: { type, label, currency: "USD", trialDays: 0 } };
  }
  const amount = toCents(form.price);
  if (!amount) return { ok: false, message: "Enter a price above zero, like 8 or 4.50." };
  if (type === "usage" && !form.unit.trim()) return { ok: false, message: "Say what one use is, like \"report\" or \"task\"." };
  const trialDays = Number(form.trialDays || "0");
  if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 90) return { ok: false, message: "A free trial is 0 to 90 days." };
  return {
    ok: true,
    pricing: {
      type,
      amount,
      currency: form.currency,
      label: "",
      trialDays: type === "subscription" ? trialDays : 0,
      ...(type === "subscription" ? { period: form.period } : {}),
      ...(type === "usage" ? { unit: form.unit.trim() } : {}),
    },
  };
}

/** Loads one of your agents into the form, to edit its listing. */
export function formFromAgent(a: AgentRecord): DeveloperForm {
  const p = a.pricing;
  return {
    ...EMPTY_FORM,
    name: a.name,
    id: a.id,
    idTouched: true,
    tagline: a.tagline,
    description: a.description,
    avatar: a.avatar,
    color: a.color,
    category: a.category,
    runtime: a.runtime.type === "webhook" ? "webhook" : "sdk",
    webhookUrl: a.runtime.type === "webhook" ? a.runtime.url : "",
    scopes: a.scopes,
    pricingType: p.type,
    price: p.amount ? String(p.amount / 100) : "",
    currency: p.currency,
    period: p.period ?? "month",
    trialDays: String(p.trialDays ?? 0),
    unit: p.unit ?? "",
    freeLabel: p.type === "free" || p.type === "sample" ? p.label : "",
    visibility: a.visibility,
    starterPrompts: a.starterPrompts.join("\n"),
    config: a.config.map((f) => ({ ...newField(), label: f.label, key: f.key, keyTouched: true, type: f.type, required: f.required, help: f.help, placeholder: f.placeholder, options: f.options.join("\n") })),
    abilities: abilityDrafts(a.abilities),
    screenshots: a.screenshots,
    pictures: a.pictures,
    editing: a.id,
  };
}

export type BuildResult = { ok: true; manifest: AgentManifest } | { ok: false; field: keyof DeveloperForm | "form"; message: string };

/** `app`: the brand's name, for the messages. */
export function buildManifest(form: DeveloperForm, publisherName: string, app = "W4"): BuildResult {
  if (!form.name.trim()) return { ok: false, field: "name", message: "Give your agent a name." };
  if (!AGENT_ID_RE.test(form.id))
    return { ok: false, field: "id", message: "Use 2–39 lowercase letters, numbers or dashes, starting with a letter or number." };
  if (!form.tagline.trim()) return { ok: false, field: "tagline", message: "Add a one-line description for the store card." };
  if (form.runtime === "webhook" && !/^https?:\/\/[^\s]+$/i.test(form.webhookUrl.trim()))
    return { ok: false, field: "webhookUrl", message: `Enter the full URL ${app} should call, like https://example.com/w4.` };
  if (!/^#[0-9a-f]{6}$/i.test(form.color)) return { ok: false, field: "color", message: "Pick a color like #ece7f3." };
  const pricing = buildPricing(form);
  if (!pricing.ok) return { ok: false, field: "price", message: pricing.message };
  const fields = buildFields(form.config);
  if (!fields.ok) return { ok: false, field: "config", message: fields.message };
  const abilities = buildAbilities(form.abilities);
  if (!abilities.ok) return { ok: false, field: "abilities", message: abilities.message };
  const candidate = {
    id: form.id,
    name: form.name.trim(),
    tagline: form.tagline.trim(),
    description: form.description.trim(),
    avatar: form.avatar.trim() || "🤖",
    color: form.color,
    category: form.category,
    publisher: { name: publisherName || "Independent developer", verified: false },
    runtime: form.runtime === "webhook" ? { type: "webhook" as const, url: form.webhookUrl.trim() } : { type: "sdk" as const },
    scopes: form.scopes,
    defaultMode: "mention" as const,
    pricing: pricing.pricing,
    starterPrompts: parsePrompts(form.starterPrompts),
    screenshots: form.screenshots,
    pictures: form.pictures,
    config: fields.fields,
    abilities: abilities.abilities,
    visibility: form.visibility,
  };
  const parsed = AgentManifest.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, field: (issue?.path[0] as keyof DeveloperForm) ?? "form", message: issue?.message ?? "Check the form." };
  }
  return { ok: true, manifest: parsed.data };
}

export function quickstart(apiUrl: string, name: string): string {
  return [
    `import { createAgent } from "@w4/agent-sdk";`,
    ``,
    `const agent = await createAgent({`,
    `  agentToken: process.env.W4_AGENT_TOKEN,`,
    `  apiUrl: "${apiUrl}",`,
    `  name: ${JSON.stringify(name || "My agent")},`,
    `});`,
    ``,
    `agent.onMessage(async (ctx) => {`,
    `  if (ctx.shouldRespond) await ctx.reply(\`You said: \${ctx.text}\`);`,
    `});`,
    ``,
    `await agent.start();`,
  ].join("\n");
}

export function webhookSnippet(): string {
  return [
    `import { createHmac, timingSafeEqual } from "node:crypto";`,
    ``,
    `// Verify every request: X-W4-Signature = hex(HMAC-SHA256(secret, rawBody))`,
    `const expected = createHmac("sha256", process.env.W4_WEBHOOK_SECRET).update(rawBody).digest("hex");`,
    `if (!timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers["x-w4-signature"]))) return res.status(401).end();`,
    ``,
    `// body.type: "message" | "app_call" | "approval" | "joined"`,
    `res.json({ messages: [{ text: \`Hi \${body.event.senderName}!\` }] });`,
  ].join("\n");
}
