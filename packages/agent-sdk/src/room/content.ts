// Pure builders for message event content.
import { W4, type Suggestion } from "@w4/events";
import { hasMarkdown, markdownToHtml } from "../format/markdown.js";
import type { ReplyOptions, SuggestionInput } from "../types.js";

export const MAX_SUGGESTIONS = 4;

export function normalizeSuggestions(input: SuggestionInput[] | undefined): Suggestion[] | undefined {
  if (!input?.length) return undefined;
  const out = input
    .map((s) => (typeof s === "string" ? { label: s } : s))
    .map((s) => ({ ...s, label: s.label.trim().slice(0, 80) }))
    .filter((s) => s.label.length > 0)
    .slice(0, MAX_SUGGESTIONS);
  return out.length ? out : undefined;
}

export interface Relation {
  /** Thread root, when the triggering message was in a thread. */
  threadRoot?: string;
  /** Event to quote / reply to. */
  inReplyTo?: string;
}

export function relatesTo(rel: Relation | undefined): Record<string, unknown> | undefined {
  if (!rel) return undefined;
  if (rel.threadRoot) {
    return {
      rel_type: "m.thread",
      event_id: rel.threadRoot,
      is_falling_back: !rel.inReplyTo,
      ...(rel.inReplyTo ? { "m.in_reply_to": { event_id: rel.inReplyTo } } : {}),
    };
  }
  if (rel.inReplyTo) return { "m.in_reply_to": { event_id: rel.inReplyTo } };
  return undefined;
}

/** Text (markdown) → m.room.message content with sanitized HTML and W4 extensions. */
export function textContent(text: string, opts: ReplyOptions = {}, rel?: Relation): Record<string, unknown> {
  const content: Record<string, unknown> = {
    msgtype: opts.notice ? "m.notice" : "m.text",
    body: text,
    [W4.AGENT_KEY]: true,
    "m.mentions": opts.mentions?.length ? { user_ids: opts.mentions } : {},
  };
  if (hasMarkdown(text)) {
    content.format = "org.matrix.custom.html";
    content.formatted_body = markdownToHtml(text);
  }
  const suggestions = normalizeSuggestions(opts.suggestions);
  if (suggestions) content[W4.SUGGESTIONS_KEY] = suggestions;
  const r = relatesTo(rel);
  if (r) content["m.relates_to"] = r;
  return { ...content, ...opts.extra };
}

/** An m.replace edit of a previous message. */
export function editContent(eventId: string, text: string, opts: ReplyOptions = {}): Record<string, unknown> {
  const newContent = textContent(text, opts);
  delete newContent["m.relates_to"];
  return {
    msgtype: newContent.msgtype,
    body: `* ${text}`,
    ...(newContent.formatted_body ? { format: "org.matrix.custom.html", formatted_body: `* ${String(newContent.formatted_body)}` } : {}),
    [W4.AGENT_KEY]: true,
    "m.mentions": {},
    "m.new_content": newContent,
    "m.relates_to": { rel_type: "m.replace", event_id: eventId },
  };
}
