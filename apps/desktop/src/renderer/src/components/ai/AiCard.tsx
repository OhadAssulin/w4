// The private AI card (docs/plan/ai/2-summaries.md): only you see it, it streams in, its citations open the
// messages, and follow-up questions make it a small private chat. Beside the selection on desktop, a bottom
// sheet on phones. It's drawn in <body>, so native web pages step aside for it (useOverlayOpen).

import { Copy, RefreshCw, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { stripCitations } from "@w4/ai";
import { Button } from "@/components/common/Button";
import { revealInTimeline } from "@/components/conversation/reveal";
import { askFollowUp, canFollowUp, closeCard, regenerate, sendCardToChat, useAiCards, type AiCardData } from "@/core/ai/cards";
import { newSinceCard, updateSummary } from "@/core/ai/conversation";
import { ai, useAi } from "@/core/ai/store";
import { useTimeline } from "@/stores/timeline";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";
import { AiText } from "./AiText";

const WIDTH = 440;

/** Beside the selection: below it when there's room, else above; pinned top-right without one. */
function placement(anchor: AiCardData["anchor"]): React.CSSProperties {
  if (!anchor) return { top: 84, right: 24, width: WIDTH };
  const left = Math.min(Math.max(12, anchor.x - 40), window.innerWidth - WIDTH - 12);
  const below = window.innerHeight - anchor.y > 360;
  return below ? { left, top: anchor.y + 14, width: WIDTH } : { left, bottom: window.innerHeight - anchor.y + 14, width: WIDTH };
}

/** Scroll to the message and light it up for a moment. */
function openRef(card: AiCardData, ref: number): void {
  const eventId = card.refs[ref];
  if (!card.roomId || !eventId) return;
  const ui = useUi.getState();
  if (ui.view.type !== "room" || ui.view.roomId !== card.roomId) ui.go({ type: "room", roomId: card.roomId });
  revealInTimeline(card.roomId, eventId);
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-event="${CSS.escape(eventId)}"]`);
    el?.animate([{ boxShadow: "0 0 0 3px var(--w4-accent)", borderRadius: "18px" }, { boxShadow: "0 0 0 0 transparent", borderRadius: "18px" }], { duration: 1600 });
  }, 120);
}

function Status({ card }: { card: AiCardData }) {
  if (card.status === "error") {
    return (
      <div className="rounded-[10px] bg-warn-soft px-3 py-2.5 text-[13px] text-warn-ink">
        {card.error ?? "Something went wrong."}
        <Button size="sm" variant="ghost" className="ml-2" onClick={regenerate}>Try again</Button>
      </div>
    );
  }
  if (card.status !== "running" || card.answer || card.turns.length) return null;
  const what = card.scope.split(" · ")[0];
  const reading = card.progress ? `Reading ${what}… ${card.progress.done} of ${card.progress.of}` : `Reading ${what}…`;
  return <p className="animate-pulse text-[13px] text-muted">{reading}</p>;
}

function PrivacyLine() {
  const state = useAi((s) => s.state);
  const host = state?.host;
  const fresh = Boolean(host && !state?.noted.includes(host));
  // The first time a connection is used: say where the text went. It stays for this card, and is marked seen.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!fresh || !host) return;
    setShown(true);
    void ai?.noteSeen(host);
  }, [fresh, host]);
  if (!shown) return null;
  return <p className="mb-2.5 rounded-[8px] bg-lavender px-3 py-2 text-[12px] leading-[17px] text-ink-2">Sent to {host} from this device. Others in the conversation aren't told.</p>;
}

function FollowUp({ card }: { card: AiCardData }) {
  const [q, setQ] = useState("");
  if (!canFollowUp(card) || card.status === "error") return null;
  const ask = () => {
    askFollowUp(q);
    setQ("");
  };
  return (
    <input
      aria-label="Ask about this"
      placeholder="Ask about this…"
      value={q}
      disabled={card.status === "running"}
      onChange={(e) => setQ(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && q.trim() && ask()}
      className="mt-3 h-10 w-full rounded-[9px] border border-line bg-surface px-3 text-[14px] text-ink outline-none placeholder:text-faint focus:border-lavender-card-line disabled:opacity-60"
    />
  );
}

/** New messages arrived after what a conversation summary covers: Update. */
function useCanUpdate(card: AiCardData): boolean {
  useTimeline((s) => (card.covered ? s.byRoom[card.covered.roomId]?.items : undefined));
  return card.status === "done" && Boolean(newSinceCard());
}

function Actions({ card }: { card: AiCardData }) {
  const done = card.status === "done" && Boolean(card.answer);
  const canUpdate = useCanUpdate(card);
  const copy = () => void navigator.clipboard.writeText(stripCitations(card.answer)).then(() => useUi.getState().toast("Copied"));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <Button size="sm" variant="ghost" icon={<Copy size={14} />} disabled={!done} onClick={copy}>Copy</Button>
      <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} disabled={card.status === "running"} onClick={regenerate}>Regenerate</Button>
      {canUpdate && <Button size="sm" variant="ghost" icon={<RefreshCw size={14} />} onClick={updateSummary}>Update</Button>}
      <span className="flex-1" />
      {card.roomId && <Button size="sm" variant="soft" icon={<Send size={14} />} disabled={!done} onClick={sendCardToChat}>Send to chat</Button>}
    </div>
  );
}

function Body({ card }: { card: AiCardData }) {
  const exists = useCallback((n: number) => Boolean(card.refs[n]), [card.refs]);
  const onRef = (n: number) => openRef(card, n);
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <PrivacyLine />
      {card.note && <p className="mb-2 text-[12px] text-muted">{card.note}</p>}
      <Status card={card} />
      {card.answer && <AiText text={card.answer} exists={exists} onRef={onRef} streaming={card.status === "running" && !card.turns.length} />}
      {card.turns.map((t, i) =>
        t.role === "user" ? (
          <p key={i} dir="auto" className="mt-3 ml-8 rounded-[12px] bg-lavender-row px-3 py-2 text-[14px] text-ink">{t.content}</p>
        ) : (
          <div key={i} className="mt-2">
            {t.content ? <AiText text={t.content} exists={exists} onRef={onRef} /> : <p className="animate-pulse text-[13px] text-muted">Thinking…</p>}
          </div>
        ),
      )}
      <FollowUp card={card} />
      <Actions card={card} />
    </div>
  );
}

export function AiCard() {
  const card = useAiCards((s) => s.card);
  const phone = usePhone();
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeCard();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card]);
  if (!card) return null;
  const frame = phone
    ? "fixed inset-x-0 bottom-0 max-h-[72vh] rounded-t-[18px] pb-[env(safe-area-inset-bottom)]"
    : "fixed max-h-[min(560px,70vh)] rounded-[14px]";
  return createPortal(
    <section
      role="dialog"
      aria-label={`AI ${card.title.toLowerCase()}`}
      data-ai-card=""
      style={phone ? undefined : placement(card.anchor)}
      className={`animate-pop z-[75] flex flex-col border border-line bg-surface shadow-[0_22px_54px_-18px_rgba(18,26,36,0.45)] ${frame}`}
    >
      <header className="flex items-start gap-2.5 px-4 pt-3.5 pb-2.5">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[14px] font-semibold text-ink">{card.title} · {card.scope}</h2>
          <p className="text-[12px] text-muted">{card.model} · only you see this</p>
        </div>
        <button type="button" aria-label="Close" onClick={closeCard} className="rounded-[7px] p-1 text-muted hover:bg-hover hover:text-ink">
          <X size={16} />
        </button>
      </header>
      <Body card={card} />
    </section>,
    document.body,
  );
}
