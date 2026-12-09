// Markdown → sanitized HTML. Every HTML string rendered in the UI goes through here.
import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true });

const ALLOWED_TAGS = [
  "a", "b", "strong", "i", "em", "u", "s", "del", "code", "pre", "blockquote", "p", "br",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "table", "thead", "tbody",
  "tr", "th", "td", "span", "sup", "sub",
];

/** Both are pure (fixed config, no hooks) and run for the same messages on every timeline rebuild: remember recent results. */
const CACHE_SIZE = 500;
const sanitized = new Map<string, string>();
const rendered = new Map<string, string>();

function cached(cache: Map<string, string>, input: string, compute: (input: string) => string): string {
  const hit = cache.get(input);
  if (hit !== undefined) {
    // Most recently used goes last, so the oldest is the one dropped.
    cache.delete(input);
    cache.set(input, hit);
    return hit;
  }
  const out = compute(input);
  cache.set(input, out);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
  return out;
}

export function sanitize(html: string): string {
  return cached(sanitized, html, (input) =>
    DOMPurify.sanitize(input, {
      ALLOWED_TAGS,
      ALLOWED_ATTR: ["href", "title", "data-mention", "data-w4-app", "data-w4-ability"],
      ALLOWED_URI_REGEXP: /^(https?:|mailto:|#)/i,
    }),
  );
}

export function renderMarkdown(text: string): string {
  return cached(rendered, text, (input) => sanitize(marked.parse(input, { async: false })));
}

/** True when the text has markdown worth sending as formatted_body. */
export function looksLikeMarkdown(text: string): boolean {
  return /(\*\*|__|`|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|\[[^\]]+\]\([^)]+\)|^>\s)/m.test(text);
}

export { escapeHtml } from "@w4/app-kit";
