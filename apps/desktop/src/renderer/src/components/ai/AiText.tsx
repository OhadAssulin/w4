// A model's answer: markdown through core/markdown.ts (DOMPurify), right to left when it's Hebrew or Arabic,
// with each citation ([12]) as a small chip that opens the message. Chips are made with DOM APIs on the
// sanitized output's text nodes, so no model text is ever parsed as HTML outside DOMPurify.

import { parseCitations } from "@w4/ai";
import { useLayoutEffect, useRef } from "react";
import { renderMarkdown } from "@/core/markdown";

const CHIP = "ai-ref mx-px inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-lavender px-1 align-[1px] text-[10.5px] font-semibold text-accent-strong hover:bg-lavender-row";

function linkCitations(root: HTMLElement, exists: (ref: number) => boolean): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (!/\[\d/.test(node.data) || node.parentElement?.closest("code, pre")) continue;
    const frag = document.createDocumentFragment();
    for (const s of parseCitations(node.data, exists)) {
      if (s.type === "text") frag.append(s.text);
      else {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = CHIP;
        chip.dataset.ref = String(s.ref);
        chip.setAttribute("aria-label", `Open message ${s.ref}`);
        chip.textContent = String(s.ref);
        frag.append(chip);
      }
    }
    node.replaceWith(frag);
  }
}

export function AiText({ text, exists, onRef, streaming }: { text: string; exists: (ref: number) => boolean; onRef: (ref: number) => void; streaming?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = renderMarkdown(text);
    linkCitations(el, exists);
  }, [text, exists]);
  return (
    <div
      ref={ref}
      dir="auto"
      data-ai-text=""
      data-streaming={streaming ? "" : undefined}
      onClick={(e) => {
        const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-ref]");
        if (chip) onRef(Number(chip.dataset.ref));
      }}
      className="prose-msg selectable text-[14.5px] leading-[22px] text-ink break-words"
    />
  );
}
