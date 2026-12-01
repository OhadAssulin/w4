// Developer tab: form state → AgentManifest (validated with the shared schema).
import { AgentManifest, type AgentScope } from "@w4/events";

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
  pricing: string;
  visibility: "public" | "private";
  starterPrompts: string;
}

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
  pricing: "Free",
  visibility: "private",
  starterPrompts: "",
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

export type BuildResult = { ok: true; manifest: AgentManifest } | { ok: false; field: keyof DeveloperForm | "form"; message: string };

export function buildManifest(form: DeveloperForm, publisherName: string): BuildResult {
  if (!form.name.trim()) return { ok: false, field: "name", message: "Give your agent a name." };
  if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(form.id))
    return { ok: false, field: "id", message: "Use 2–39 lowercase letters, numbers or dashes, starting with a letter or number." };
  if (!form.tagline.trim()) return { ok: false, field: "tagline", message: "Add a one-line description for the store card." };
  if (form.runtime === "webhook" && !/^https?:\/\/[^\s]+$/i.test(form.webhookUrl.trim()))
    return { ok: false, field: "webhookUrl", message: "Enter the full URL Web4 should call, like https://example.com/w4." };
  if (!/^#[0-9a-f]{6}$/i.test(form.color)) return { ok: false, field: "color", message: "Pick a color like #ece7f3." };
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
    pricing: { type: "free" as const, label: form.pricing.trim() || "Free" },
    starterPrompts: parsePrompts(form.starterPrompts),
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
