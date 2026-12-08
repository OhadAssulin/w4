// Harness steps for App AI:
//   select-text:<message text>|<part>     select <part> inside the message containing <message text>
//   select-across:<first text>|<last text> select from the first message's text to the end of the last one's
//   ai-card                               the open AI card's text (header, answer), or "no card"
//   ai-done                               until the card's answer is complete: "ok (<answer>)"
//   ai-ref:<n>                            click citation <n> in the card: "ok (<the message it opened>)"
import { useAiCards } from "@/core/ai/cards";
import { useUi } from "@/stores/ui";
import { useTimeline } from "@/stores/timeline";
import { sleep, waitUntil } from "./dom";

function bubbleWith(text: string): HTMLElement | null {
  const ui = useUi.getState();
  const items = useTimeline.getState().byRoom[ui.view.type === "room" ? ui.view.roomId : ""]?.items ?? [];
  const item = items.findLast((i) => i.kind === "message" && i.body.includes(text));
  return item ? document.querySelector<HTMLElement>(`[data-event="${CSS.escape(item.id)}"]`) : null;
}

/** The text node and offset where `part` starts inside `root`. */
function findText(root: Node, part: string): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const at = node.data.indexOf(part);
    if (at >= 0) return { node, offset: at };
  }
  return null;
}

function select(range: Range): string {
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  return `ok (${JSON.stringify(sel?.toString().slice(0, 120) ?? "")})`;
}

async function selectText(arg: string): Promise<string> {
  const [message = "", part = message] = arg.split("|");
  await waitUntil(() => Boolean(bubbleWith(message)), 15_000);
  const body = bubbleWith(message)?.querySelector(".prose-msg");
  const found = body ? findText(body, part) : null;
  if (!found) return `not found: ${part}`;
  const range = document.createRange();
  range.setStart(found.node, found.offset);
  range.setEnd(found.node, found.offset + part.length);
  return select(range);
}

async function selectAcross(arg: string): Promise<string> {
  const [first = "", last = ""] = arg.split("|");
  await waitUntil(() => Boolean(bubbleWith(first) && bubbleWith(last)), 15_000);
  const a = bubbleWith(first)?.querySelector(".prose-msg");
  const b = bubbleWith(last)?.querySelector(".prose-msg");
  if (!a || !b) return `not found: ${a ? last : first}`;
  const range = document.createRange();
  range.setStartBefore(a.firstChild ?? a);
  range.setEndAfter(b.lastChild ?? b);
  return select(range);
}

const cardEl = () => document.querySelector<HTMLElement>("[data-ai-card]");

async function refStep(n: string): Promise<string> {
  const card = useAiCards.getState().card;
  const chip = cardEl()?.querySelector<HTMLElement>(`[data-ref="${CSS.escape(n)}"]`);
  if (!card || !chip) return `not found: citation ${n} (${cardEl()?.innerText.slice(0, 200) ?? "no card"})`;
  chip.click();
  await sleep(700);
  const eventId = card.refs[Number(n)] ?? "";
  const target = document.querySelector<HTMLElement>(`[data-event="${CSS.escape(eventId)}"]`);
  const r = target?.getBoundingClientRect();
  const inView = Boolean(r && r.bottom > 0 && r.top < window.innerHeight);
  if (!target) return `not found: message ${eventId}`;
  const text = target.innerText.slice(0, 80).replace(/\s+/g, " ");
  return inView ? `ok (in view: ${text})` : `failed: not in view: ${text}`;
}

export async function aiStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "select-text":
      return selectText(arg);
    case "select-across":
      return selectAcross(arg);
    case "ai-card":
      return cardEl()?.innerText.replace(/\s+/g, " ").slice(0, 400) ?? "no card";
    case "ai-done": {
      const ok = await waitUntil(() => useAiCards.getState().card?.status !== "running", 60_000);
      const card = useAiCards.getState().card;
      if (!ok || !card) return `timeout: ${card?.status ?? "no card"}`;
      return card.status === "error" ? `error: ${card.error}` : `ok (${card.turns.at(-1)?.content ?? card.answer})`.slice(0, 400);
    }
    case "ai-ref":
      return refStep(arg);
    default:
      return null;
  }
}
