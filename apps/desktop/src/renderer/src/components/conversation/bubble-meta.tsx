// A bubble's time (and "Edited"), bottom-right inside it, like WhatsApp: on the
// last line of the text when there's room, on a line of its own when there isn't.
// An invisible copy at the end of the text keeps that room; the visible one is
// drawn over it. On a picture or video it sits on the media, in a dark pill.
import { clockTime } from "@/core/format";
import type { MessageItem } from "@/core/types";

export const metaText = (item: Pick<MessageItem, "ts" | "edited">): string => `${item.edited ? "Edited " : ""}${clockTime(item.ts)}`;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The invisible copy, at the end of the last line. */
export function MetaSpacer({ text }: { text: string }) {
  return (
    <span aria-hidden="true" className="msg-meta-spacer">
      {text}
    </span>
  );
}

/** Formatted text ending in a block the time can't share a line with: a list, code, a quote, a table, a heading. */
const BLOCK_END = /(<\/(ul|ol|li|pre|blockquote|table|h[1-6]|div)>|<hr\s*\/?>)\s*$/i;

/**
 * Formatted text (an agent's markdown, a formatted message): the copy goes at the
 * end of its last line, inside its last paragraph, so the time can share that line.
 * `inline` false: it ends with a block (a list, code), and the time takes a line of its own.
 */
export function withMetaSpacer(html: string, text: string): { html: string; inline: boolean } {
  const spacer = `<span aria-hidden="true" class="msg-meta-spacer">${escape(text)}</span>`;
  const end = /<\/p>\s*$/i.exec(html);
  if (end) return { html: `${html.slice(0, end.index)}${spacer}${html.slice(end.index)}`, inline: true };
  if (BLOCK_END.test(html)) return { html, inline: false };
  // Inline formatting without paragraphs ("my pick is <strong>…</strong>"): right after it.
  return { html: `${html.trimEnd()}${spacer}`, inline: true };
}

/** A line of its own for the time, under content it can't share a line with (a file, a voice message, a list). */
export function MetaLine() {
  return <div aria-hidden="true" className="h-[14px]" />;
}

/** The time, bottom-right in the bubble; `title`: the full date. */
export function MetaTime({ text, title, overMedia }: { text: string; title: string; overMedia: boolean }) {
  return (
    <span
      title={title}
      data-msg-time=""
      className={`absolute text-[11px] leading-[14px] whitespace-nowrap tabular-nums select-none ${
        overMedia ? "right-[10px] bottom-[10px] rounded-full bg-black/45 px-1.5 py-px text-white" : "right-[11px] bottom-[6px] text-faint"
      }`}
    >
      {text}
    </span>
  );
}
