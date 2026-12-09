// A phone's tab switcher, as Arc's on iPhone: every open conversation, website and
// app tab in this profile as a card, the one you used last first, in a row you
// swipe through. The card in the middle is in front, its neighbours tucked behind
// it. Tap it to go there (a card at the side comes to the middle first); Done,
// Escape or the system's Back goes back to where you were.
import { List, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openAppTab } from "@/components/sidebar/app-tab-actions";
import { previewTimelines } from "@/core/matrix/engine";
import type { OpenTab } from "@/core/open-tabs";
import { usageKey } from "@/core/tab-usage";
import { useEscape } from "@/hooks/useEscape";
import { usePhone } from "@/hooks/usePhone";
import { showSite, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import { OpenTabIcon, TabPreview, useOpenTabName } from "./TabCard";
import { useOpenTabs } from "./use-open-tabs";

/** A card's width: most of the screen, with its neighbours showing at the sides. */
const CARD = "min(72vw, 330px)";
/** Cards this far from the middle (in cards) draw their whole preview. */
const NEAR = 3;
/** Conversations whose timelines are brought up to date for their cards when the switcher opens. */
const WARM = 10;

const close = () => useUi.getState().set({ switcherOpen: false });

function openTab(t: OpenTab): void {
  const ui = useUi.getState();
  if (t.kind === "room") ui.go({ type: "room", roomId: t.room.roomId });
  else if (t.kind === "site") showSite(t.tab.id);
  else openAppTab(t.app);
  close();
}

/** Each card's depth from how far it is from the middle: smaller, behind, and drawn in toward it. */
function useDepth(scroller: React.RefObject<HTMLDivElement | null>, cards: React.RefObject<(HTMLElement | null)[]>, onMiddle: (i: number) => void) {
  const frame = useRef(0);
  const apply = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestD = Infinity;
    cards.current.forEach((c, i) => {
      if (!c) return;
      const d = (c.offsetLeft + c.offsetWidth / 2 - mid) / c.offsetWidth;
      const a = Math.min(Math.abs(d), 2.5);
      if (a < bestD) [best, bestD] = [i, a];
      const pull = -Math.sign(d) * Math.min(a, 1.5) * c.offsetWidth * 0.16;
      c.style.transform = `translateX(${pull.toFixed(1)}px) scale(${(1 - a * 0.07).toFixed(3)})`;
      c.style.zIndex = String(100 - Math.round(a * 10));
      c.style.opacity = String(Math.max(0, 1 - Math.max(0, a - 1.2) * 0.8));
    });
    onMiddle(best);
  };
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(apply);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { apply, onScroll };
}

function Card({ t, i, middle, current, cards, onTap }: { t: OpenTab; i: number; middle: number; current: boolean; cards: React.RefObject<(HTMLElement | null)[]>; onTap: (i: number) => void }) {
  const name = useOpenTabName(t);
  const front = i === middle;
  return (
    <div
      ref={(el) => {
        cards.current[i] = el;
      }}
      role="listitem"
      data-tab-card={t.key}
      data-front={front ? "" : undefined}
      className="relative flex h-full max-h-[640px] shrink-0 snap-center flex-col justify-center gap-2.5 py-2 will-change-transform"
      style={{ width: CARD }}
    >
      <div className={`flex h-6 min-w-0 items-center justify-center gap-2 px-2 text-white transition-opacity ${front ? "opacity-100" : "opacity-70"}`}>
        <OpenTabIcon t={t} size={16} />
        <span className="truncate text-[14px] font-semibold">{name}</span>
      </div>
      <button
        type="button"
        onClick={() => onTap(i)}
        aria-label={front ? `Open ${name}` : `Show ${name}`}
        className={`relative min-h-0 flex-1 overflow-hidden rounded-[22px] text-left shadow-[0_22px_50px_-14px_rgba(0,0,0,0.75)] ${current ? "ring-2 ring-white/80" : ""}`}
      >
        <TabPreview t={t} name={name} full={Math.abs(i - middle) <= NEAR} />
      </button>
    </div>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-white active:bg-white/25">
      {children}
    </button>
  );
}

function Switcher() {
  // Taken once, when it opens: going somewhere from here re-sorts them next time.
  const live = useOpenTabs();
  const [entries] = useState(live);
  const view = useUi((s) => s.view);
  const site = useOldWeb((s) => (s.draft ? null : s.activeId));
  const here = usageKey(view, site);
  const scroller = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const [middle, setMiddle] = useState(0);
  const { apply, onScroll } = useDepth(scroller, cards, setMiddle);
  useEscape(close);
  // Starts at what's on screen (the first card, unless it isn't open in the list).
  useLayoutEffect(() => {
    const start = Math.max(0, entries.findIndex((t) => t.key === here));
    const el = scroller.current;
    const card = cards.current[start];
    if (el && card) el.scrollLeft = card.offsetLeft + card.offsetWidth / 2 - el.clientWidth / 2;
    apply();
  }, []);
  useEffect(() => {
    previewTimelines(entries.filter((t) => t.kind === "room").slice(0, WARM).map((t) => t.key));
  }, [entries]);
  const tap = (i: number) => {
    const t = entries[i];
    if (!t) return;
    if (i === middle) return t.key === here ? close() : openTab(t);
    cards.current[i]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };
  const count = entries.length;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Open tabs"
      className="animate-pop fixed inset-0 z-[60] flex flex-col bg-[#17131f]/88 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white backdrop-blur-xl"
    >
      <header className="flex h-12 shrink-0 items-center justify-between px-4">
        <span className="text-[15px] font-semibold" data-open-tabs={count}>
          {count === 1 ? "1 open tab" : `${count} open tabs`}
        </span>
        <button type="button" onClick={close} className="h-9 rounded-full px-3 text-[16px] font-semibold text-white active:bg-white/15">
          Done
        </button>
      </header>
      {count ? (
        <div
          ref={scroller}
          onScroll={onScroll}
          role="list"
          aria-label="Open tabs, the one you used last first"
          className="flex min-h-0 flex-1 snap-x snap-mandatory items-center overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {/* Room at both ends, so the first and last cards can come to the middle. */}
          <div aria-hidden="true" className="h-px shrink-0" style={{ width: `calc((100vw - ${CARD}) / 2)` }} />
          {entries.map((t, i) => (
            <Card key={t.key} t={t} i={i} middle={middle} current={t.key === here} cards={cards} onTap={tap} />
          ))}
          <div aria-hidden="true" className="h-px shrink-0" style={{ width: `calc((100vw - ${CARD}) / 2)` }} />
        </div>
      ) : (
        <p className="flex flex-1 items-center justify-center px-10 text-center text-[15px] text-white/70">Nothing open yet. Start a conversation or open a website.</p>
      )}
      <footer className="flex h-[72px] shrink-0 items-center justify-center gap-8">
        <RoundButton label="All conversations" onClick={() => useUi.getState().go({ type: "home" })}>
          <List size={20} strokeWidth={1.9} />
        </RoundButton>
        <RoundButton
          label="Open a person, agent, conversation or website"
          onClick={() => {
            close();
            useUi.getState().set({ launcherOpen: true });
          }}
        >
          <Plus size={22} strokeWidth={2} />
        </RoundButton>
      </footer>
    </div>
  );
}

/** Phones only, over everything (in <body>, so websites' native pages step aside for it). */
export function TabSwitcher() {
  const open = useUi((s) => s.switcherOpen);
  const phone = usePhone();
  if (!open || !phone) return null;
  return createPortal(<Switcher />, document.body);
}
