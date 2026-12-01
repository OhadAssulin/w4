// Markdown → Matrix HTML (org.matrix.custom.html).
//
// Safe by construction: the input is HTML-escaped first, then a small set of
// markdown constructs is turned into whitelisted tags. Links are limited to
// http(s) and mailto. Supports paragraphs, line breaks, headings, bold,
// italic, strikethrough, inline code, fenced code, block quotes, lists, links.

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

function inline(text: string): string {
  const codes: string[] = [];
  let out = escape(text).replace(/`([^`\n]+)`/g, (_, code: string) => {
    codes.push(`<code>${code}</code>`);
    return `\uE000${codes.length - 1}\uE000`;
  });
  out = out
    .replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_, label: string, url: string) => `<a href="${url}">${label}</a>`)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>")
    .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return out.replace(/\uE000(\d+)\uE000/g, (_, i: string) => codes[Number(i)]!);
}

type Block = { kind: "p" | "h" | "quote" | "ul" | "ol" | "code"; lines: string[]; level?: number };

function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  let cur: Block | null = null;
  const push = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^```/.test(line)) {
      push();
      const body: string[] = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]!); i++) body.push(lines[i]!);
      blocks.push({ kind: "code", lines: body });
      continue;
    }
    if (!line.trim()) {
      push();
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const q = /^>\s?(.*)$/.exec(line);
    if (h) {
      push();
      blocks.push({ kind: "h", lines: [h[2]!], level: Math.min(6, h[1]!.length) });
    } else if (ul || ol) {
      const kind = ul ? "ul" : "ol";
      if (!cur || (cur as Block).kind !== kind) {
        push();
        cur = { kind, lines: [] };
      }
      (cur as Block).lines.push((ul ?? ol)![1]!);
    } else if (q) {
      if (!cur || (cur as Block).kind !== "quote") {
        push();
        cur = { kind: "quote", lines: [] };
      }
      (cur as Block).lines.push(q[1]!);
    } else {
      if (!cur || (cur as Block).kind !== "p") {
        push();
        cur = { kind: "p", lines: [] };
      }
      (cur as Block).lines.push(line);
    }
  }
  push();
  return blocks;
}

export function markdownToHtml(src: string): string {
  const html = renderBlocks(src);
  // A single paragraph renders cleaner without the wrapper.
  const single = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return single && !single[1]!.includes("<p>") ? single[1]! : html;
}

function renderBlocks(src: string): string {
  return parseBlocks(src)
    .map((b) => {
      switch (b.kind) {
        case "code":
          return `<pre><code>${escape(b.lines.join("\n"))}</code></pre>`;
        case "h":
          return `<h${b.level}>${inline(b.lines[0] ?? "")}</h${b.level}>`;
        case "ul":
        case "ol":
          return `<${b.kind}>${b.lines.map((l) => `<li>${inline(l)}</li>`).join("")}</${b.kind}>`;
        case "quote":
          return `<blockquote>${b.lines.map(inline).join("<br>")}</blockquote>`;
        default:
          return `<p>${b.lines.map(inline).join("<br>")}</p>`;
      }
    })
    .join("");
}

/** True when the text uses markdown that changes its rendering. */
export function hasMarkdown(src: string): boolean {
  return /(\*\*|__|`|~~|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+[.)]\s|^>|\[[^\]]+\]\(|(^|\W)[*_][^*_\n]+[*_](\W|$))/m.test(src);
}
