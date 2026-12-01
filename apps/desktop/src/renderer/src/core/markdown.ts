// Markdown → sanitized HTML. Every HTML string rendered in the UI goes through here.
import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true });

const ALLOWED_TAGS = [
  "a", "b", "strong", "i", "em", "u", "s", "del", "code", "pre", "blockquote", "p", "br",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "table", "thead", "tbody",
  "tr", "th", "td", "span", "sup", "sub",
];

export function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ["href", "title", "data-mention"],
    ALLOWED_URI_REGEXP: /^(https?:|mailto:|#)/i,
  });
}

export function renderMarkdown(text: string): string {
  return sanitize(marked.parse(text, { async: false }));
}

/** True when the text has markdown worth sending as formatted_body. */
export function looksLikeMarkdown(text: string): boolean {
  return /(\*\*|__|`|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|\[[^\]]+\]\([^)]+\)|^>\s)/m.test(text);
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
