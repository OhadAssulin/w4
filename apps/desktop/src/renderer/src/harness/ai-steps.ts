// Harness steps for App AI:
//   select-text:<message text>|<part>     select <part> inside the message containing <message text>
//   select-across:<first text>|<last text> select from the first message's text to the end of the last one's
//   ai-card                               the open AI card's text (header, answer), or "no card"
//   ai-done                               until the card's answer is complete: "ok (<answer>)"
//   ai-ref:<n|first>                      click citation <n> (or the first) in the card: "ok (<the message it opened>)"
//   send-many:<count>|<text, {n} numbered> send that many messages here, fast (Catch me up's backlog)
//   send-mention:<member name>|<text>     send "@Name text" as a real mention of them
//   mark-read                             your read receipt at the newest message here (a hidden window has no focus)
//   chord:<code>[+shift][+meta][+ctrl][+alt]  press a key with modifiers (e.g. chord:KeyS+shift+meta, a shortcut)
import { useAiCards } from "@/core/ai/cards";
import { mx } from "@/core/matrix/client";
import { sendText } from "@/core/matrix/messages";
import { useRooms } from "@/stores/rooms";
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

async function refStep(arg: string): Promise<string> {
  const card = useAiCards.getState().card;
  const chip = cardEl()?.querySelector<HTMLElement>(arg === "first" ? "[data-ref]" : `[data-ref="${CSS.escape(arg)}"]`);
  const n = chip?.dataset.ref ?? arg;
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

const currentRoom = () => {
  const view = useUi.getState().view;
  return view.type === "room" ? view.roomId : null;
};

async function sendMany(arg: string): Promise<string> {
  const roomId = currentRoom();
  const [n = "0", ...text] = arg.split("|");
  if (!roomId) return "error: not in a conversation";
  for (let i = 1; i <= Number(n); i++) await sendText(roomId, text.join("|").replaceAll("{n}", String(i)));
  return `ok (${n} sent)`;
}

async function sendMention(arg: string): Promise<string> {
  const roomId = currentRoom();
  const [name = "", ...text] = arg.split("|");
  const member = roomId ? useRooms.getState().rooms[roomId]?.members.find((m) => m.name === name) : undefined;
  if (!roomId || !member) return `not found: ${name}`;
  await sendText(roomId, `@${name} ${text.join("|")}`, [{ userId: member.userId, name, isAgent: member.isAgent }]);
  return "ok";
}

async function markRead(): Promise<string> {
  const room = mx().getRoom(currentRoom() ?? "");
  const last = room?.getLiveTimeline().getEvents().findLast((e) => e.getId()?.startsWith("$"));
  if (!last) return "error: nothing to mark";
  await mx().sendReadReceipt(last);
  return `ok (${last.getId()})`;
}

function chord(arg: string): string {
  const [code = "", ...mods] = arg.split("+");
  const has = (m: string) => mods.includes(m);
  window.dispatchEvent(new KeyboardEvent("keydown", { code, key: code.replace(/^Key/, "").toLowerCase(), shiftKey: has("shift"), metaKey: has("meta"), ctrlKey: has("ctrl"), altKey: has("alt"), bubbles: true, cancelable: true }));
  return "ok";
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
    case "send-many":
      return sendMany(arg);
    case "send-mention":
      return sendMention(arg);
    case "mark-read":
      return markRead();
    case "chord":
      return chord(arg);
    default:
      return null;
  }
}
